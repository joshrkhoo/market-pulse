<div align="center">

# Market Pulse

**A global market dashboard for equity indices, sector and cross-asset ETFs, commodity futures, AI and robotics companies, and large-cap stocks, built on Yahoo Finance data.**

A trading-terminal style dashboard covering 84 markets across the US, UK, Europe, Australia, Hong Kong and Japan. It shows live quotes, price history for any market, and multi-market comparisons rebased to 100 in local currency or after FX. Every market also gets a **machine-learning forecast of next week's volatility**, and the site shows the walk-forward backtest behind it.

[**Live dashboard →**](https://market-pulse.joshrkhoo.com/)

![Next.js](https://img.shields.io/badge/Next.js-000?logo=nextdotjs&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-3178c6?logo=typescript&logoColor=white)
![Tailwind](https://img.shields.io/badge/Tailwind-0f172a?logo=tailwindcss&logoColor=38bdf8)
![Recharts](https://img.shields.io/badge/Recharts-22b5bf)
![FastAPI](https://img.shields.io/badge/FastAPI-009688?logo=fastapi&logoColor=white)
![yfinance](https://img.shields.io/badge/yfinance-6001d2?logo=yahoo&logoColor=white)
![pytest](https://img.shields.io/badge/tested_with-pytest-0a9edc?logo=pytest&logoColor=white)

<img src="docs/screenshots/dashboard.png" alt="Market Pulse dashboard" width="900">

</div>

---

## Demo

### Explore any market

Arrow keys or a click move through the watchlist, `/` jumps to search, and the chart turns green or red with the range's return. Hover the chart to read any day's price and its change since the start of the range.

<p align="center"><img src="docs/screenshots/explore.gif" alt="Browsing markets, searching and switching chart ranges" width="880"></p>

### Compare markets, then check the forecasts' track record

Add up to six markets with the `+` beside each one. Pick **Local** to compare each market in its own currency, or a base currency (USD, AUD, EUR, GBP, JPY, HKD) to include FX moves. Further down, the **How accurate are the forecasts?** panel shows the out-of-sample backtest.

<p align="center"><img src="docs/screenshots/compare.gif" alt="Comparing markets across currencies and viewing the backtest" width="880"></p>

<details>
<summary><b>More screenshots</b></summary>
<br>

**Forecast accuracy panel**

<img src="docs/screenshots/accuracy.png" alt="Model performance panel" width="800">

**Phone layout**

<img src="docs/screenshots/mobile.png" alt="Phone layout" width="320">

</details>

## Dashboard features

- **Three-column terminal layout**: watchlist on the left, the selected market in the centre, insights on the right. Below 1280px it collapses to two columns, and to one on phones
- **Watchlist** of all 84 markets with live price, daily change and an open/closed dot. It has search (`/`), category chips with counts, and ↑/↓ keyboard navigation. Prices **flash green or red** when a refresh moves them
- **Market detail**: large live quote, daily change, open/close, session status (e.g. `Closed · Opens Fri 09:30`), past-month annualised volatility and the typical move over the next 5 days
- **Price chart** with ranges `1D`, `1W`, `1M`, `3M`, `6M`, `YTD`, `1Y`, `5Y`, `MAX`. It's an area chart coloured by the range's return, with a dashed line at the starting price and a hover readout
- **Volatility outlook** for the selected market: leads with the typical move over the next 5 trading days (e.g. ±5.8%) and the price range that implies, then the typical daily move, the annualised forecast, a comparison with both the past week and month, and annualised bars for like-for-like comparison
- **Volatility history** for the selected market: realised volatility against the forecasts made for each week beforehand (out of sample), next week's forecast as a dot, an optional HAR overlay, `1Y`/`5Y`/`All` ranges, and that market's own accuracy
- **Model performance panel**: headline backtest numbers, forecasts vs reality through the 2020 crash and the last 12 months, improvement by year, and a six-model table with significance tests
- **Compare performance**: up to **6** markets rebased to 100 over any range. Chips double as the legend, the tooltip ranks markets at the hovered date, and return cards show local vs base-currency returns. On `1D`/`1W`, intraday bars share one clock, so Tokyo's session sits before New York's
- **Screener**: sortable table of the current group (last, open, day %, past-month volatility, next-week forecast, session)
- **Top movers**, **market breadth** by group (click a group to filter), and **exchange sessions** for each region
- **Auto-refresh** every **75 seconds**, shown by a draining ring on the refresh button. If the first load fails (e.g. during an API redeploy), it retries after 5 seconds
- Respects `prefers-reduced-motion`

## Coverage

84 tickers in seven groups, filterable with the category chips in the watchlist:

| Group | Tickers |
|---|---|
| **Indices** | S&P 500 `^GSPC`, NASDAQ `^IXIC`, Dow `^DJI`, Russell 2000 `^RUT`, FTSE 100 `^FTSE`, Euro Stoxx 50 `^STOXX50E`, ASX 200 `^AXJO`, Hang Seng `^HSI`, Nikkei 225 `^N225` |
| **Sectors** | The 11 SPDR sector ETFs: `XLK` `XLF` `XLV` `XLY` `XLP` `XLE` `XLI` `XLB` `XLU` `XLRE` `XLC` |
| **Cross-asset** | VIX `^VIX`, gold `GLD`, silver `SLV`, oil `USO`, long Treasuries `TLT`, high-yield credit `HYG`, US dollar `UUP` |
| **Commodities** | Futures: WTI `CL=F`, Brent `BZ=F`, natural gas `NG=F`, gasoline `RB=F`, gold `GC=F`, silver `SI=F`, copper `HG=F`, platinum `PL=F`, corn `ZC=F`, wheat `ZW=F`, soybeans `ZS=F`, coffee `KC=F`, sugar `SB=F` |
| **AI** | NVIDIA, Microsoft, Alphabet, Amazon, Meta, Broadcom, AMD, TSMC, ASML, Arm, Oracle, Palantir, CoreWeave, SoftBank `9984.T` |
| **Robotics** | Intuitive Surgical `ISRG`, Teradyne `TER` (Universal Robots), Rockwell `ROK`, Symbotic `SYM`, Fanuc `6954.T`, Yaskawa `6506.T`, Robotics & AI ETF `BOTZ` |
| **Stocks** | 23 other US large caps across sectors (AAPL, TSLA, JPM, LLY, XOM, …) |

Indices (and VIX) are quoted as a **level**; stocks, ETFs and futures as a **price**.

- **OpenAI and Anthropic are private**, so they can't be quoted. The AI group holds their
  listed backers instead: Microsoft and SoftBank (OpenAI), Amazon and Alphabet (Anthropic),
  and NVIDIA (both).
- **Commodity futures** use Yahoo's continuous front-month contracts, so a contract roll can
  show as a small jump. Grains and softs are quoted in US cents, as the exchanges quote them.
  Their session status follows the real futures hours, including CME Globex's overnight
  session (Sunday 18:00 to Friday 17:00 New York time, with a daily one-hour break).
- WTI crude closed at **−$37.63** on 20 April 2020. Log returns don't exist for negative
  prices, so the research pipeline treats those days as missing.

The sector, cross-asset and commodity groups double as the cross-section for planned PCA /
regime work.

## Research pipeline

The `research/` package is the offline modelling side of the project: volatility
forecasting, regime detection and (later) return ranking. Models are fitted offline and
only their results are served, so nothing heavy runs inside an API request.

It has two foundation pieces (a price store and a walk-forward splitter) and the first
model built on them, a **next-week volatility forecaster** that powers the dashboard's
Volatility column.

### Price store: `research/data.py`

**What:** a local Parquet copy of daily OHLCV for all 84 dashboard tickers, about 690k rows
going back to 1928 for the S&P 500.

**Why:** research reruns experiments constantly. Fetching from Yahoo each time is slow
and rate-limited, and the data isn't stable, because Yahoo revises past adjusted prices.
A fixed local snapshot makes results reproducible, so if a score changes, the code
changed and not the data.

**How:**
- The first run downloads full history. Later runs fetch only the last couple of weeks
  and merge them in, so a nightly update takes seconds.
- Overlapping days are compared. If Yahoo has re-adjusted a ticker's history (a new
  dividend or split), that ticker is re-downloaded in full so old and new prices are on
  the same scale.
- Today's possibly unfinished bar is dropped, and writes are atomic.
- A quality report flags duplicates, bad prices, gaps, zero volume and large moves
  without changing anything.
- `log_returns()` computes each ticker's returns over **its own** trading days, so a
  Hong Kong holiday doesn't distort US returns. Missing days stay `NaN`, never 0.

### Walk-forward splitter: `research/splits.py`

**What:** train/test splits for time series. Each fold trains on the past and tests on
the next calendar year, then rolls forward.

**Why:** a random split, the ML-course default, lets the model train on the future and
"predict" the past. That's look-ahead bias, the most common way financial backtests lie.

**How:**
- Expanding windows (all history) or rolling windows (last N years).
- A **purge gap** equal to the target horizon is removed from the end of each training
  set. A 5-day-ahead target needs `gap=5`, because the label on the last training day
  is built from days inside the test year.
- `assert_no_leakage()` checks every fold, and the test suite proves the properties.

```bash
pip install -r research/requirements.txt
python -m research.data update     # ~20 s first run, seconds afterwards
python -m research.data check      # quality report
pytest research/tests/
```

### Volatility forecaster

**What:** predicts each market's volatility for the next 5 trading days. Six models are
compared: Naive, HAR, HAR-log, GARCH(1,1), Ridge and LightGBM.

**Why volatility:** price direction is close to a coin flip, but volatility clusters, so
it is genuinely forecastable. It is also directly useful for risk and position sizing.

**How:** 12 features known at the close (realised variance over 1/5/22 days, high–low
range variance, VIX, recent returns, volume), log targets with a bias correction, and
walk-forward testing over **21 years (2006–2026)** scored with QLIKE.

**Result (S&P 500, out of sample):**

| model | QLIKE vs HAR benchmark | years beating HAR |
|---|---|---|
| **Ridge** | **−18.3%** (significant, p < 0.0001) | **20 / 21** |
| LightGBM | −14.0% | 16 / 21 |
| GARCH(1,1) | +0.1% (a tie) | 10 / 21 |

The linear model wins. LightGBM fails in 2008–09 because trees can't forecast
volatility above anything seen in training.

<p align="center"><img src="research/results/GSPC/forecast_2020.png" alt="Volatility forecasts through the 2020 crash" width="860"></p>

**On the dashboard:** a GitHub Action runs every weekday after the US close. It
downloads prices, runs the tests, fits Ridge for each ticker and commits the forecasts.
The API serves them from that file at `/api/volatility`, so no model ever runs inside a
request. The experiment's results are exported once to `backtest.json` and served at
`/api/volatility/backtest`. They power the site's **How accurate are the forecasts?** panel.

Every other market is backtested too, with a lighter run (Ridge vs HAR and naive, at least
5 years of training before the first test year). Ridge beats HAR on **71 of 80** markets,
63 of them significantly; the median gain is 13%. Gold and copper are the clear exceptions.
These results feed the **Volatility history** chart for whichever market is selected.

```bash
python -m research.volatility run               # rerun the S&P 500 experiment (~1 min)
python -m research.volatility export            # refresh the live forecasts
python -m research.volatility export-backtest   # refresh the site's accuracy panel from the saved results
python -m research.volatility backtest-markets  # backtest every market for the volatility chart (~5 min)
```

Full explanation, design decisions, results and limitations: **[research/README.md](research/README.md)**.

## Project structure

```text
market-pulse/
├── backend/app/
│   ├── main.py           # FastAPI routes + response caches
│   ├── config.py         # Instruments, periods, currencies, cache TTLs
│   ├── models.py         # Pydantic request/response models
│   ├── cache.py          # Tiny in-memory TTL cache
│   ├── data/volatility.json    # Forecasts written by the nightly workflow
│   ├── data/backtest.json      # Walk-forward results for the accuracy panel
│   ├── data/backtest_markets.json  # Per-market backtests for the volatility chart
│   └── services/
│       ├── yfinance_client.py  # Snapshots + history from Yahoo
│       ├── market_hours.py     # Open/closed from regular session hours
│       ├── fx.py               # Fetch + cache FX rate series
│       ├── currency_convert.py # Align FX to trading dates, convert to base
│       ├── rebase.py           # Rebase a series to 100 + window return
│       ├── comparison.py       # Orchestrates compare: native → FX → rebase
│       └── volatility.py       # Serves precomputed forecasts + backtest results
├── frontend/src/components/
│   ├── Dashboard.tsx     # State, polling and the three-column layout
│   ├── Watchlist.tsx     # Search, category chips, keyboard nav, price flashes
│   ├── MarketDetail.tsx  # Big quote, stats strip, range picker + MarketChart
│   ├── VolatilityHistory.tsx  # Selected market: realised vs forecast volatility
│   ├── Insights.tsx      # Volatility outlook, top movers, breadth, exchanges
│   ├── ComparePanel.tsx  # Compare set, pickers + ComparisonChart
│   ├── ModelPerformance.tsx  # Backtest evidence for the forecasts
│   ├── Screener.tsx      # Sortable table of the current group
│   ├── TopBar.tsx        # Brand, live status, refresh ring
│   └── ui.tsx            # Panel, segmented control, change pill, skeleton
├── research/             # Offline modelling (not deployed)
│   ├── data.py           # Parquet price store: incremental updates, quality checks, log returns
│   ├── splits.py         # Walk-forward splits with purge gap + leakage check
│   ├── features.py       # Volatility target + features (HAR, Parkinson, VIX, returns, volume)
│   ├── models.py         # Naive, HAR, HAR-log, GARCH, Ridge, LightGBM
│   ├── metrics.py        # QLIKE, vol-point RMSE, Diebold-Mariano
│   ├── evaluate.py       # Walk-forward runner + score tables
│   ├── volatility.py     # CLI: run experiment / export live forecasts / export backtest
│   ├── results/          # Committed experiment tables and plots
│   ├── tests/            # Offline tests (fake downloader, simulated GARCH data)
│   └── README.md         # How and why it works
├── scripts/              # CLI utilities
├── .github/workflows/    # Nightly volatility forecast refresh
├── ROADMAP.md            # Deferred features / backlog
└── visualisation.py      # Early yfinance + matplotlib experiment
```

The compare pipeline is deliberately split into small services (`fx` → `currency_convert`
→ `rebase`, tied together by `comparison`) so each step is unit-testable in isolation.

## Quick start

### 1. Backend

```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
uvicorn backend.app.main:app --reload --port 8000
```

### 2. Snapshot script (no UI)

```bash
python scripts/fetch_snapshot.py
```

### 3. Frontend

```bash
cd frontend
cp .env.local.example .env.local
npm install
npm run dev
```

Live dashboard: [https://market-pulse.joshrkhoo.com/](https://market-pulse.joshrkhoo.com/)

## API endpoints

| Method | Path | Description |
|---|---|---|
| `GET` | `/health` | Health check |
| `GET` | `/api/markets` | Current quote, open, close, and daily return for all tickers |
| `GET` | `/api/markets/snapshot?symbol=^GSPC` | Current quote for one ticker |
| `GET` | `/api/markets/history?symbol=^GSPC&period=1M` | Historical close series (native currency) |
| `GET` | `/api/markets/compare?period=3M&perspective=base&base_currency=USD&symbols=^GSPC,^HSI` | Rebase each symbol to 100 (`perspective=local` per-currency, or `base` after FX) |
| `GET` | `/api/volatility` | Next-week volatility forecasts per ticker (precomputed nightly; see Research pipeline) |
| `GET` | `/api/volatility/market?symbol=` | One market's backtest: realised vs forecast volatility over time, plus its headline accuracy |
| `GET` | `/api/volatility/accuracy` | Headline accuracy for every tested market, best first |
| `GET` | `/api/volatility/backtest` | Walk-forward accuracy of the forecasts on the S&P 500: headline numbers, per-model and per-year scores, chart series |

Supported single-asset chart periods: `1D`, `1W`, `1M`, `3M`, `1Y`, `MAX`.  
Comparison periods: every chart range (`1D` and `1W` use intraday bars). Perspectives: `local`, `base`. Base currencies: `USD`, `AUD`, `EUR`, `GBP`, `JPY`, `HKD`.  
Compare up to **6** symbols per request; omit `symbols` to default to the five core indices.

## How the compare chart works

**Interaction:** clicking a watchlist row opens that market's single-asset chart (native prices).
The **+** beside each row (or **+ Compare** on the detail panel) is separate: it adds or removes a
market from the compare set (up to **6**). The set shows as removable chips that double as the legend,
and each market keeps one **colour** across the watchlist, chips, chart and return cards.

**Pipeline (per market):**

1. Fetch the native close series from Yahoo: daily bars, or 5-minute (`1D`) and hourly (`1W`)
   bars for the intraday ranges.
2. If the perspective is **base**, fetch the FX series (`1 native = X base`), inverting the pair
   if Yahoo only quotes it the other way, and align it to the asset's trading dates — missing
   FX dates use the most recent previous rate (never filled with `0`). Same-currency assets use a
   rate of `1`. The **local** perspective skips this step entirely.
   - Daily ranges align on each market's own trading date.
   - Intraday ranges align on UTC timestamps, so each bar uses the FX rate at that moment.
     FX is fetched over a wider window than the prices, so a market that opened before the
     FX window started (Tokyo, for example) still has a rate to use.
3. Convert (native × FX) when in the base perspective, then **rebase to 100** so every line
   starts at the same point and relative performance is comparable.

**Returns shown per market:**

- **Local return** — native-currency performance only (no FX).
- **Base-currency return** — includes FX; only shown in the base perspective. Conversion always
  runs *before* rebasing. Neither figure is labelled as a realised trading return.

## Caching

Responses are cached in-memory with short TTLs so the UI can poll without hammering Yahoo:

- Snapshots (`/api/markets`, `/api/markets/snapshot`): **15s**
- History (`/api/markets/history`): **60s**
- Comparison (`/api/markets/compare`): **120s** (keyed by period, perspective, base currency, symbols). The markets in one request are fetched in parallel
- FX rate series: **300s**

## Tests

```bash
pytest backend/tests/      # API
pytest research/tests/     # research pipeline (offline)
```

Covers FX inversion, alignment of FX to trading dates, missing-date handling, rebasing, and the
local vs base return perspectives.

## Notes

- Daily percentage change uses the prior **trading** close, not the prior calendar day.
- Session status uses regular weekday hours (including lunch breaks and overnight futures sessions) and does not include public holidays.
- Quotes auto-refresh every **75 seconds**. The header shows “updated X ago”, and the refresh button's ring drains until the next poll; clicking it refreshes immediately.
- Open is the session open. Close is the last completed session close (previous close while the market is still open). When a market is closed, Current and Close are often the same.
- Indexes are quoted as a **level**; stocks, ETFs and futures are quoted as a **price**.
- Yahoo Finance data is delayed — this is not a real-time trading system.
- Deploys are path-filtered: Railway (`railway.json`) only redeploys the API when `backend/` or `requirements.txt` change, including the nightly forecast commit. Vercel (`frontend/vercel.json`) only rebuilds the site when `frontend/` changes.
- Index levels are not directly comparable across markets; add them to the **compare chart** (rebased to 100) or use percentage returns.
- On the compare chart, **local return** is native-currency performance only; **base-currency return** includes FX. Conversion runs before rebasing. This is not labelled as realised return.
- The compare chart's **return perspective** and base currency are scoped to that chart (default USD). Picking **Local** applies no FX, so the returns on the chips are native-currency only. The single-asset chart stays in each asset’s native currency.

## Glossary

| Term | Meaning |
|---|---|
| **Volatility** | How much a market swings, as the annualised standard deviation of daily returns. 20% means a typical year's move is about ±20%; divide by √52 (~7) for a typical week and √252 (~16) for a typical day. It measures the size of moves, not their direction |
| **Realised volatility** | Volatility measured from returns that have already happened, here over the past week or month, or the week after a forecast was made |
| **Log return** | `ln(today / yesterday)`. Close to the simple % change for small moves, but adds up across days, which is why the models use it. The site shows simple % to users |
| **Rebased to 100** | Every line in the compare chart starts at 100, so 110 means +10% since the start of the range, whatever the market's price level |
| **Local vs base-currency return** | Local: the market's return in its own currency. Base currency: converted into e.g. USD first, so currency moves are included |
| **Out of sample / walk-forward** | Each year is forecast by models trained only on earlier years, then the window rolls forward. Every forecast in the accuracy charts was made without seeing the future |
| **Look-ahead bias** | Accidentally letting a model use information it couldn't have had at the time. Walk-forward testing and the purge gap prevent it |
| **Purge gap** | Rows dropped from the end of each training set, because their 5-day targets overlap the test period |
| **HAR** | Heterogeneous Autoregressive model: a regression of next week's volatility on the past day, week and month. The standard benchmark |
| **GARCH** | Classic econometric model where today's variance depends on yesterday's shock and yesterday's variance |
| **Ridge** | Linear regression with a penalty that shrinks coefficients, so it doesn't overreact to noise. The live model on the site |
| **LightGBM** | Gradient-boosted decision trees: a flexible machine-learning model, tested as a competitor |
| **Naive** | "Next week will look like last week." The floor every model has to beat |
| **Parkinson variance** | A volatility estimate from the day's high–low range, less noisy than close-to-close returns |
| **VIX** | Cboe's index of the S&P 500's expected 30-day volatility, implied by option prices. Used as a model input |
| **QLIKE** | The main error score for volatility forecasts. Lower is better, and it punishes under-predicting risk more than over-predicting it |
| **RMSE (vol pts)** | Root-mean-square forecast error, in percentage points of annualised volatility |
| **Diebold–Mariano test** | A test of whether one model's forecast errors are significantly smaller than another's, or the gap could be luck (p < 0.05 = significant) |

## Sources

**Data**

- Prices, FX rates and the VIX: [Yahoo Finance](https://finance.yahoo.com/), through the [yfinance](https://github.com/ranaroussi/yfinance) library. Quotes are delayed, and Yahoo's terms apply to the data
- The VIX is calculated and published by [Cboe Global Markets](https://www.cboe.com/tradable_products/vix/)

**Methods**

- Corsi, F. (2009). A simple approximate long-memory model of realized volatility. *Journal of Financial Econometrics*, 7(2), 174–196. (HAR)
- Bollerslev, T. (1986). Generalized autoregressive conditional heteroskedasticity. *Journal of Econometrics*, 31(3), 307–327. (GARCH)
- Hoerl, A. E., & Kennard, R. W. (1970). Ridge regression: Biased estimation for nonorthogonal problems. *Technometrics*, 12(1), 55–67.
- Ke, G., et al. (2017). LightGBM: A highly efficient gradient boosting decision tree. *Advances in Neural Information Processing Systems*, 30.
- Parkinson, M. (1980). The extreme value method for estimating the variance of the rate of return. *Journal of Business*, 53(1), 61–65.
- Duan, N. (1983). Smearing estimate: A nonparametric retransformation method. *Journal of the American Statistical Association*, 78(383), 605–610. (log-model correction)
- Patton, A. J. (2011). Volatility forecast comparison using imperfect volatility proxies. *Journal of Econometrics*, 160(1), 246–256. (QLIKE)
- Diebold, F. X., & Mariano, R. S. (1995). Comparing predictive accuracy. *Journal of Business & Economic Statistics*, 13(3), 253–263.
- López de Prado, M. (2018). *Advances in Financial Machine Learning*. Wiley. (purging overlapping labels in time-series validation)

**Software**

- Backend: [FastAPI](https://fastapi.tiangolo.com/), [pandas](https://pandas.pydata.org/), [Pydantic](https://docs.pydantic.dev/)
- Research: [scikit-learn](https://scikit-learn.org/), [LightGBM](https://lightgbm.readthedocs.io/), [arch](https://arch.readthedocs.io/) (GARCH), [NumPy](https://numpy.org/), [PyArrow](https://arrow.apache.org/docs/python/), [Matplotlib](https://matplotlib.org/)
- Frontend: [Next.js](https://nextjs.org/), [React](https://react.dev/), [Tailwind CSS](https://tailwindcss.com/), [Recharts](https://recharts.org/)
- Hosting: [Vercel](https://vercel.com/) (site) and [Railway](https://railway.com/) (API)
