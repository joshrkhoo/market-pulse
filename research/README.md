# Research pipeline

Offline modelling work for Market Pulse: volatility forecasting, regime detection and,
later, cross-sectional return ranking. It sits next to the dashboard but never runs
inside an API request. Models are fitted here, and only their results get served.

This document covers the **data foundation**, the two pieces every model builds on:

1. [**Price store**](#1-price-store-datapy) (`data.py`): a local, reproducible copy of daily prices
2. [**Walk-forward splitter**](#2-walk-forward-splitter-splitspy) (`splits.py`): honest train/test splits for time series

```text
yfinance ──► data.py ──► research/data/prices.parquet
                               │
                     log returns · features · targets
                               │
                splits.py (walk-forward, purged gap)
                               │
            HAR · GARCH · ridge · LightGBM ──► score per fold
```

## Quick start

```bash
source .venv/bin/activate
pip install -r research/requirements.txt

python -m research.data update     # first run downloads ~30 years for 57 tickers (~20 s)
python -m research.data summary    # rows and date range per ticker
python -m research.data check      # data quality report
pytest research/tests/             # offline tests (no network)
```

```python
from research import data, splits

prices = data.load_prices()                  # long table: one row per (date, symbol)
rets = data.log_returns(prices)              # wide table: dates × symbols

spx = rets["^GSPC"].dropna()
folds = splits.walk_forward(spx.index, min_train_years=10, gap=5)
print(splits.describe(folds))
```

---

## 1. Price store (`data.py`)

### Purpose

The live dashboard calls Yahoo on every request, which suits quotes that change every
minute. Research is different: you rerun experiments hundreds of times, and you need
the data to stay **fixed** between runs.

| Fetching from Yahoo every run | Local Parquet store |
|---|---|
| Slow: 57 tickers × decades of data | Loads in well under a second |
| Rate limits and occasional failures | Works offline once downloaded |
| Yahoo quietly revises past adjusted prices | One snapshot, so results reproduce |
| A score change could be your code *or* the data | Only your code changes |

If a model's score moves from 0.62 to 0.58, this is how you know it was your feature
change and not Yahoo editing history.

### What it stores

Daily OHLCV for every ticker in the dashboard catalog (`backend/app/config.py` is the
single source of truth, so adding a ticker to the app adds it here too). The table is
in long format with one row per (date, symbol):

| column | meaning |
|---|---|
| `date` | trading day (exchange-local date, no time) |
| `symbol` | Yahoo ticker, e.g. `^GSPC`, `XLK` |
| `open` `high` `low` `close` | raw prices as traded |
| `adj_close` | close adjusted for splits and dividends: **use this for returns** |
| `volume` | shares traded (often 0 for indices, by design) |

**Why adjusted prices matter:** when a stock splits 4-for-1, its raw price falls 75%
overnight. Fed raw closes, a model sees a crash and volatility estimates blow up.
`adj_close` rescales history so splits and dividends don't show up as price moves.

**Why Parquet:** a compressed columnar format. The full store (~520k rows, back to 1928
for the S&P 500) is about 15 MB, and dates and floats keep their types. CSV would be
several times larger and slower, and would lose types. The file lives in
`research/data/` and is git-ignored; regenerate it with `update`.

### How updating works

```text
first run           → download full history for every ticker
later runs          → fetch from (last stored date − 10 days) to today, merge, dedupe
adjustment changed? → re-download that ticker's full history
today's bar         → dropped (that session may still be trading)
```

- **Incremental:** after the first run, an update only downloads the last couple of
  weeks, so a nightly job takes seconds.
- **Overlap window (`OVERLAP_DAYS = 10`):** the re-fetched days replace stored ones,
  which picks up late corrections and gives two copies of the same days to compare.
- **Re-adjustment detection:** when a company pays a dividend, Yahoo rescales
  *all* past `adj_close` values. Appending new rows to old ones would mix two scales
  and create a fake jump. The updater compares the adjustment factor
  (`adj_close / close`) on the overlapping days. If it changed, that ticker's history
  is re-downloaded in full.
- **Atomic writes:** the file is written to a temp path and then swapped in, so a
  crash mid-write never corrupts the store.
- **Tickers removed from the catalog** stay in the store; nothing is deleted silently.

### Data quality checks

`python -m research.data check` flags rows for review. It never changes data, because a
20% move can be real (October 1987, March 2020).

| flag | rule | typical cause |
|---|---|---|
| `duplicate` | same (date, symbol) twice | provider glitch |
| `non_positive_price` | any price ≤ 0 | bad tick |
| `high_below_low` | high < low | bad tick |
| `large_move` | \|daily log return\| > 0.2 (VIX exempt) | crashes, earnings, or a missed split |
| `gap` | > 7 calendar days between rows | long closures or missing data |
| `zero_volume` | volume = 0 (indices exempt) | thin early history |

On the current data every `gap` flag is a real closure: the 1933 US bank holiday,
Japanese New Year closures, and Japan's 10-day Golden Week in 2019.

### Mixed markets: holidays and time zones

The universe spans six markets, which creates two traps:

- **Different holidays.** On 4 July the S&P is closed but the Hang Seng trades.
  `log_returns()` computes each ticker's return over **its own** trading days before
  aligning them into one table. A closed market gets `NaN` on that date, and its next
  return covers the whole gap. Missing values are **never filled with 0**: a 0 would
  claim the market was open and flat. (The dashboard's FX alignment uses the same rule.)
- **Time zones.** The Nikkei closes about 14 hours before the S&P opens on the same
  calendar date. "Same date" doesn't mean "same moment", which matters when one market
  is used to predict another. Lag Asian data appropriately in features.

Tickers also start at different dates (XLC in 2018, XLRE in 2015, the other sectors in
1998). Earlier rows are simply absent, so choose a window where the tickers you need exist.

### Log returns

Models use log returns, not prices:

$$r_t = \ln\left(\frac{P_t}{P_{t-1}}\right)$$

Prices trend and aren't comparable across assets (the S&P at 7,000 vs XLK at 210).
Returns are on a common scale, roughly stationary, and log returns add up over time
(a week's return is the sum of its daily returns).

---

## 2. Walk-forward splitter (`splits.py`)

### Purpose

A random train/test split, the default in most ML courses, **cheats** on time series:

```text
random split:   [train][TEST][train][train][TEST][train] …
                        ↑ the model has trained on data from after this test day
```

The model learns from 2022 and then "predicts" 2021. The backtest looks great and the
model fails live. This is **look-ahead bias**, the most common error in financial ML.

### How it works

Walk-forward validation only ever predicts the future. Train on the past, test on the
next calendar year, then roll forward one year:

```text
fold 1:  [======= train 2000–2009 =======]  gap  [test 2010]
fold 2:  [======== train 2000–2010 ========]  gap  [test 2011]
fold 3:  [========= train 2000–2011 =========]  gap  [test 2012]
```

This mirrors deployment: you fit on everything you know, then live through the next
year. You also get **one score per year**, which shows *when* a model works. For
example, a model that only works in calm markets will fail in 2008 and 2020.

| option | meaning |
|---|---|
| `min_train_years` | history required before the first test year |
| `test_years` | length of each test block (default 1 calendar year) |
| `window="expanding"` | training keeps all history (more data, but old regimes stay in) |
| `window="rolling", train_years=N` | training keeps only the last N years (adapts faster) |
| `gap` | rows purged from the end of each training set (see below) |
| `first_test_year`, `last_test_year` | limit which years are tested |

Each `Fold` holds integer positions (`fold.train`, `fold.test`) for `.iloc`, plus its
date ranges. `describe(folds)` prints them as a table.

### The purge gap

Targets usually look ahead. The volatility target is *next week's* realised volatility,
built from days t+1 … t+5. Take the training row on 31 December: its label uses days
from early January, which are inside the test year. Information leaks across the boundary.

The fix is to drop the last `gap` rows of each training set, with `gap` equal to the
target horizon:

```text
[========== train ==========] ×××××  [===== test =====]
                              ↑ 5 rows purged for a 5-day target
```

This is the "purging" step from Marcos López de Prado's *Advances in Financial Machine
Learning*. Rule of thumb: **gap = how many rows ahead the label looks.**

On real S&P 500 data with `gap=5`, each training set ends on about 23 December and its
test year starts on the first trading day of January.

### Proving there's no leakage

`assert_no_leakage(fold, horizon)` raises if any training row's label could reach the
test block, or if train and test overlap. Call it in every experiment; it's cheap.

```python
for fold in splits.walk_forward(X.index, min_train_years=10, gap=5):
    splits.assert_no_leakage(fold, horizon=5)
    model.fit(X.iloc[fold.train], y.iloc[fold.train])
    scores.append(evaluate(model, X.iloc[fold.test], y.iloc[fold.test]))
```

The test suite checks the same properties: training always precedes testing, test
years never overlap, the gap is exactly `horizon` rows, a missing gap is caught, and
unsorted or duplicate dates are rejected.

**Rows, not days:** `gap` and `horizon` count rows of the frame you pass in. For a
daily frame that means trading days, which is what a "5-day-ahead" target means too.

---

## Tests

```bash
pytest research/tests/
```

All tests run offline. `test_data.py` uses a fake downloader, so it covers the
first-run download, incremental merges, stale rows being replaced, re-adjustment
detection, dropping today's unfinished bar, holiday-aware returns and the quality
flags. `test_splits.py` covers the properties listed above.

## Next

- Volatility forecaster: naive / HAR / GARCH baselines, then ridge and LightGBM
- Regime detector: rolling PCA on the sector ETFs, Mahalanobis turbulence, clustering
- A nightly job that runs `update`, refits, and writes results for the API to serve

See [`ROADMAP.md`](../ROADMAP.md).
