# Research pipeline

Offline modelling work for Market Pulse: volatility forecasting, regime detection and,
later, cross-sectional return ranking. It sits next to the dashboard but never runs
inside an API request. Models are fitted here, and only their results get served.

Contents:

1. [**Price store**](#1-price-store-datapy) (`data.py`): a local, reproducible copy of daily prices
2. [**Walk-forward splitter**](#2-walk-forward-splitter-splitspy) (`splits.py`): honest train/test splits for time series
3. [**Volatility forecaster**](#3-volatility-forecaster) (`features.py`, `models.py`, `metrics.py`, `evaluate.py`, `volatility.py`):
   the first model, from experiment to live dashboard column

Pieces 1 and 2 are the **data foundation** that every model builds on.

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

python -m research.data update     # first run downloads ~30 years for 84 tickers (~30 s)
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
| Slow: 84 tickers × decades of data | Loads in well under a second |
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

---

## 3. Volatility forecaster

### Purpose

Predict **how much** a market will move over the next week, not which direction.
Direction is close to a coin flip, but volatility is genuinely forecastable: calm weeks
follow calm weeks and turbulent weeks follow turbulent weeks ("volatility clustering").
A good volatility forecast is directly useful for sizing positions, setting risk limits
and pricing options, and it is the first model that ships to the dashboard.

```bash
python -m research.volatility run                # S&P 500 experiment (~1 min) -> research/results/GSPC/
python -m research.volatility run --symbol XLK   # any ticker in the store
python -m research.volatility export             # live forecasts -> backend/app/data/volatility.json
python -m research.volatility export-backtest    # saved results -> backend/app/data/backtest.json (site accuracy panel)
python -m research.volatility backtest-markets   # Ridge vs HAR on every ticker -> backend/app/data/backtest_markets.json
```

### The target

At the close of day *t*, predict next week's average daily variance:

$$y_t = \frac{1}{5}\sum_{i=1}^{5} r_{t+i}^2$$

Everything is modelled in daily variance units. For display it is converted to
**annualised volatility**, $\sqrt{252\,y}$, the familiar "the S&P runs at about 15% a
year" number. The target looks 5 rows ahead, so the walk-forward splitter uses
`gap=5` ([purge gap](#the-purge-gap)).

### Features (`features.py`)

All features use data up to and including day *t*. A test proves that changing future
prices never changes a past feature.

| feature | what it is | why it helps |
|---|---|---|
| `har_d`, `har_w`, `har_m` | log realised variance over the last 1, 5, 22 days | volatility persists; different horizons capture short and long memory |
| `pk_d`, `pk_w`, `pk_m` | log **Parkinson** variance from the daily high–low range | uses the whole day's path, so it is much less noisy than one squared close-to-close return |
| `vix` | log VIX-implied daily variance, $(\text{VIX}/100)^2/252$ | the options market's own forecast of S&P volatility |
| `ret_d`, `ret_w`, `ret_m` | log return over the last 1, 5, 22 days | the **leverage effect**: falling markets get more volatile, rising ones calmer |
| `neg_d` | squared return if the last day was down, else 0 | asymmetric reaction to losses |
| `volume_ratio` | log(volume / its 22-day mean) | unusual activity often comes before big moves |

Two details stop look-ahead bias:
- **Time zones:** the VIX closes with New York. Markets that close earlier (Tokyo, Hong
  Kong, Sydney, London, Frankfurt) only see the *previous* day's VIX.
- **Missing inputs:** a ticker that reports no volume (most indices) simply doesn't
  use that feature. Nothing is filled with 0.

### Models (`models.py`)

| model | type | idea |
|---|---|---|
| **Naive** | baseline | next week = last week's realised variance |
| **HAR** | baseline | Corsi (2009): OLS on last day / week / month variance. The standard benchmark in the literature, and hard to beat |
| **HAR-log** | baseline | HAR fitted in logs (more robust to crisis outliers) |
| **GARCH(1,1)** | baseline | the classic: $\sigma^2_t = \omega + \alpha r^2_{t-1} + \beta\sigma^2_{t-1}$, fitted by maximum likelihood, then run forward with parameters frozen |
| **Ridge** | ML | L2-regularised linear regression on all 12 features, in logs |
| **LightGBM** | ML | gradient-boosted trees on all 12 features, in logs |

Shared design choices:
- **Logs, then a correction.** Variance is very skewed, so Ridge, LightGBM and HAR-log
  fit `log(variance)`. Converting back with `exp()` underestimates the mean, so forecasts
  are scaled by a "smearing" factor (Duan, 1983). That factor is estimated on the last
  20% of each training set, out of sample, so LightGBM can't fake a small correction by
  memorising its training data.
- **No peeking at test years.** Ridge's penalty is chosen by time-ordered CV *inside*
  the training set (`TimeSeriesSplit` with a gap). LightGBM uses fixed, conservative
  settings (shallow trees, 100-row leaves, slow learning rate, subsampling) that were
  **not** tuned on test results.

### Evaluation (`metrics.py`, `evaluate.py`)

- **Sample:** S&P 500 from 1990 (when the VIX starts), so every model gets identical rows.
- **Walk-forward:** expanding window, 15 years minimum training, one fold per test year
  **2006–2026** (21 folds), `gap=5`. Every fold is checked with `assert_no_leakage`.
- **QLIKE** (primary loss): $\frac{y}{\hat y} - \ln\frac{y}{\hat y} - 1$. It is the
  standard loss for volatility forecasts: it stays reliable when the "actual" is itself
  a noisy estimate (Patton, 2011), and it punishes under-predicting risk more than
  over-predicting it.
- **RMSE in vol points:** the average forecast error in annualised volatility,
  e.g. 7.7 = off by about 7.7 percentage points.
- **Diebold–Mariano test:** is a model's loss *significantly* different from HAR's?
  It uses Newey–West standard errors because overlapping 5-day targets make consecutive
  errors correlated.

### Results: S&P 500, out of sample 2006–2026

| model | QLIKE ↓ | vs HAR | RMSE (vol pts) | DM p-value vs HAR | years beating HAR |
|---|---|---|---|---|---|
| **Ridge** | **0.366** | **−18.3%** | **7.70** | < 0.0001 | **20 / 21** |
| LightGBM | 0.385 | −14.0% | 8.27 | < 0.0001 | 16 / 21 |
| HAR | 0.448 | — | 8.37 | — | — |
| GARCH(1,1) | 0.448 | +0.1% | 8.35 | 0.96 | 10 / 21 |
| HAR-log | 0.478 | +6.8% | 8.69 | 0.0007 | 5 / 21 |
| Naive | 1.040 | +132% | 8.91 | < 0.0001 | 0 / 21 |

![Improvement over HAR by year](results/GSPC/improvement_by_year.png)

![Forecasts through the 2020 crash](results/GSPC/forecast_2020.png)

**What this shows:**

1. **The ML models beat the standard benchmark, and not by luck.** Ridge is 18% better
   than HAR on QLIKE, wins in 20 of 21 years, and the Diebold–Mariano test rejects
   "no difference" decisively. The gain comes from information HAR doesn't have: VIX
   and the high–low range. In LightGBM's feature importance, VIX alone accounts for 68%
   of the gain and Parkinson weekly variance for another 11%.
2. **Ridge beats LightGBM.** This is a well-known result with noisy financial data:
   the signal is mostly linear in logs, and a flexible model mostly adds variance.
3. **Trees can't extrapolate.** LightGBM *loses* to HAR in 2008–2009. It was trained on
   1990–2007, which never had a VIX near 80, and a tree can only predict values it has
   seen, so its forecasts stopped rising at the training maximum. The 2020 chart shows
   the same thing: Ridge, being linear, follows the crash up to about 127%, while
   LightGBM levels off near 75%. For risk forecasts, failing in exactly the scariest
   weeks is the worst place to fail.
4. **GARCH and HAR are statistically tied** (p = 0.96), as the literature usually finds
   for daily data.
5. **Honest caveat:** on plain MSE, HAR is slightly better (9.14 vs 9.78 ×10⁻⁸).
   MSE is dominated by a handful of extreme crisis weeks, which is why QLIKE is the
   standard for comparing volatility forecasts, but it's worth knowing.

Full tables: [`results/GSPC/summary.csv`](results/GSPC/summary.csv),
[`yearly_qlike.csv`](results/GSPC/yearly_qlike.csv),
[`feature_importance.csv`](results/GSPC/feature_importance.csv).

### From experiment to dashboard

```text
GitHub Action (weekdays 22:30 UTC, after the US close)
  └─ research.data update          download the latest prices
  └─ pytest research/tests         refuse to publish if anything is broken
  └─ research.volatility export    fit Ridge per ticker on all its history, forecast next week
  └─ commit backend/app/data/volatility.json  ──►  Railway redeploys the API
                                                          │
                                       GET /api/volatility (read from file, no fitting)
                                                          │
                                 dashboard "Volatility" column: past month → next week
```

- **Live model: Ridge**, the experiment's winner. Each ticker gets its own Ridge fitted
  on its full labelled history (at least 3 years), using whichever features it supports.
  VIX itself is skipped (forecasting the volatility of volatility isn't meaningful here).
- **No model runs inside an API request.** The API reads a small JSON file and re-reads
  it only when it changes.
- The table shows the **past month's realised volatility**, then **next week's
  forecast**, with ↗ / ↘ for whether the model expects things to get wilder or calmer.
  Hovering shows the past week too, plus the date of the data used.

**Reading a forecast:** models can disagree sharply. On 23 Dec 2026 the S&P's
close-to-close volatility over the past month was 25%, and HAR and GARCH, which only
see returns, forecast 22–23%. Ridge forecast 12.5% and LightGBM 13.4%. Their reasons:
the high–low range was only 13–16% (most of the big moves were overnight gaps between
sessions), VIX was below its long-run average at about 16%, and the market had just
risen 5.6% in a week, which historically comes before calmer markets. The experiment
says to trust the Ridge view on average, not on every single week.

### Limitations

- **Daily data only.** Yahoo keeps just ~60 days of intraday prices, so "realised
  variance" is built from daily returns, a noisy proxy. Five-minute data would improve
  both the target and the features.
- **The high–low range misses overnight gaps,** as in the example above.
- **VIX is a US measure.** It is still informative for other markets (global risk
  appetite moves together), but each region has its own implied-vol index that would be better.
- **Tested in depth on the S&P 500.** Other tickers use the same recipe without their
  own experiment. Run `python -m research.volatility run --symbol <ticker>` to check one.
- **Not tuned.** That's deliberate, to keep the results honest, so there is probably
  some performance left on the table.

---

## Tests

```bash
pytest research/tests/
```

All tests run offline:

- `test_data.py` uses a fake downloader. It covers the first-run download, incremental
  merges, stale rows being replaced, re-adjustment detection, dropping today's
  unfinished bar, holiday-aware returns and the quality flags.
- `test_splits.py` covers the walk-forward properties listed above.
- `test_features.py` checks the target formula, that no feature uses the future,
  Parkinson variance, the VIX conversion and the time-zone shift.
- `test_metrics.py` covers QLIKE's asymmetry, vol-point RMSE and the Diebold–Mariano test.
- `test_models.py` runs all six models end to end on a simulated GARCH process, where
  volatility is genuinely predictable, and checks the smearing correction.

## Next

- Regime detector: rolling PCA on the sector ETFs, Mahalanobis turbulence, clustering
- Feed the regime label into the volatility model as a feature
- Per-region implied volatility (VSTOXX, VXJ) instead of the VIX for non-US markets

See [`ROADMAP.md`](../ROADMAP.md).
