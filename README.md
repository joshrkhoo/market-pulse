<div align="center">

# Market Pulse

**A global market dashboard for equity indices, sector and cross-asset ETFs, and large-cap stocks, built on Yahoo Finance data.**

Live quotes and session status for the US, UK, Europe, Australia, Hong Kong and Japan. It shows price history for any market and compares markets rebased to 100, either in local currency or converted through FX into a base currency.

[**Live dashboard →**](https://market-pulse.joshrkhoo.com/)

![Next.js](https://img.shields.io/badge/Next.js-000?logo=nextdotjs&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-3178c6?logo=typescript&logoColor=white)
![Tailwind](https://img.shields.io/badge/Tailwind-0f172a?logo=tailwindcss&logoColor=38bdf8)
![Recharts](https://img.shields.io/badge/Recharts-22b5bf)
![FastAPI](https://img.shields.io/badge/FastAPI-009688?logo=fastapi&logoColor=white)
![yfinance](https://img.shields.io/badge/yfinance-6001d2?logo=yahoo&logoColor=white)
![pytest](https://img.shields.io/badge/tested_with-pytest-0a9edc?logo=pytest&logoColor=white)

<img src="docs/screenshots/overview.png" alt="Market Pulse overview table" width="860">

</div>

---

## Demo

### Price history for any market

Click a row to chart that market in its native currency, then switch between `1D`, `1W`, `1M`, `3M`, `1Y` and `MAX`. Hover the chart for exact values.

<p align="center"><img src="docs/screenshots/history.gif" alt="Switching markets and chart ranges" width="860"></p>

### Compare markets: local vs base-currency returns

Tick up to six markets in the table to plot them together, rebased to 100. Choose **Local** to see each market's own-currency performance, or pick a base currency (USD, AUD, EUR, GBP, JPY, HKD) to convert through FX first. The returns table shows how much of each move came from currency.

<p align="center"><img src="docs/screenshots/compare.gif" alt="Comparing markets across currencies" width="860"></p>

<details>
<summary><b>More screenshots</b></summary>
<br>

**Compare chart (USD view, 3M)**

<img src="docs/screenshots/compare.png" alt="Compare chart in USD" width="800">

**Full dashboard**

<img src="docs/screenshots/dashboard-full.png" alt="Full dashboard" width="800">

</details>

## Dashboard features

What the UI shows today:

- **Overview table** for each ticker: market name, region, open/closed badge, **Current** (level for indexes, price for stocks), **Open**, **Close**, **Daily %**, and last **Updated** time
- **Session status** from regular exchange hours (e.g. `Closed · Opens Fri 09:30`) — lunch breaks count as closed; public holidays are not modelled
- **Automatic refreshing** every **75 seconds**, with **Updated just now / Xs ago** and **Next refresh in Ns** next to the manual **Refresh** button
- **Historical line chart** with ranges `1D`, `1W`, `1M`, `3M`, `1Y`, `MAX` (native prices/levels)
- **Compare mode**: tick markets in the table (up to **6**) to plot them on one chart, rebased to 100. Clicking a row still opens its single-asset chart; the checkbox is separate
- **Return perspective** for the compare chart: **Local** rebases each market in its own currency (no FX), or pick a base currency (default **USD**) to convert via FX first. Shows **local return** vs **base-currency return** for the window
- Chart axis/tooltip dates include the **year** on longer ranges so MAX history stays readable
- Footer notes delayed Yahoo Finance data

## Coverage

57 tickers in four groups, filterable with the tabs above the table:

| Group | Tickers |
|---|---|
| **Indices** | S&P 500 `^GSPC`, NASDAQ `^IXIC`, Dow `^DJI`, Russell 2000 `^RUT`, FTSE 100 `^FTSE`, Euro Stoxx 50 `^STOXX50E`, ASX 200 `^AXJO`, Hang Seng `^HSI`, Nikkei 225 `^N225` |
| **Sectors** | The 11 SPDR sector ETFs: `XLK` `XLF` `XLV` `XLY` `XLP` `XLE` `XLI` `XLB` `XLU` `XLRE` `XLC` |
| **Cross-asset** | VIX `^VIX`, gold `GLD`, silver `SLV`, oil `USO`, long Treasuries `TLT`, high-yield credit `HYG`, US dollar `UUP` |
| **Stocks** | 30 US large caps across sectors (AAPL, MSFT, NVDA, JPM, XOM, …) |

Indices (and VIX) are quoted as a **level**; stocks and ETFs as a **price**. Commodities, rates
and the dollar use US-listed ETFs rather than futures so regular-session status stays accurate.
The sector and cross-asset groups double as the cross-section for planned PCA / regime /
volatility work.

## Research pipeline

The `research/` package is the offline modelling side of the project: volatility
forecasting, regime detection and (later) return ranking. Models are fitted offline and
only their results are served, so nothing heavy runs inside an API request.

It is built on two foundation pieces:

### Price store: `research/data.py`

**What:** a local Parquet copy of daily OHLCV for all 57 dashboard tickers, about 520k rows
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

Full explanation, design decisions and usage: **[research/README.md](research/README.md)**.

## Project structure

```text
market-pulse/
├── backend/app/
│   ├── main.py           # FastAPI routes + response caches
│   ├── config.py         # Instruments, periods, currencies, cache TTLs
│   ├── models.py         # Pydantic request/response models
│   ├── cache.py          # Tiny in-memory TTL cache
│   └── services/
│       ├── yfinance_client.py  # Snapshots + history from Yahoo
│       ├── market_hours.py     # Open/closed from regular session hours
│       ├── fx.py               # Fetch + cache FX rate series
│       ├── currency_convert.py # Align FX to trading dates, convert to base
│       ├── rebase.py           # Rebase a series to 100 + window return
│       └── comparison.py       # Orchestrates compare: native → FX → rebase
├── frontend/             # Next.js dashboard
├── research/             # Offline modelling (not deployed)
│   ├── data.py           # Parquet price store: incremental updates, quality checks, log returns
│   ├── splits.py         # Walk-forward splits with purge gap + leakage check
│   ├── tests/            # Offline tests (fake downloader, synthetic dates)
│   └── README.md         # How and why it works
├── scripts/              # CLI utilities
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

Supported single-asset chart periods: `1D`, `1W`, `1M`, `3M`, `1Y`, `MAX`.  
Comparison periods (daily): `1M`, `3M`, `1Y`, `MAX`. Perspectives: `local`, `base`. Base currencies: `USD`, `AUD`, `EUR`, `GBP`, `JPY`, `HKD`.  
Compare up to **6** symbols per request; omit `symbols` to default to the five core indices.

## How the compare chart works

**Interaction:** clicking a table row opens that market's single-asset chart (native prices).
The **checkbox** is separate — it adds/removes a market from the compare set (up to **6**).
The compare tray shows the current set as removable chips; each market keeps a **stable color**
across the table, tray, and chart legend.

**Pipeline (per market):**

1. Fetch the daily native close series from Yahoo.
2. If the perspective is **base**, fetch the FX series (`1 native = X base`), inverting the pair
   if Yahoo only quotes it the other way, and align it to the asset's trading dates — missing
   FX dates use the most recent previous rate (never filled with `0`). Same-currency assets use a
   rate of `1`. The **local** perspective skips this step entirely.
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
- Comparison (`/api/markets/compare`): **120s** (keyed by period, perspective, base currency, symbols)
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
- Session status uses regular weekday hours (including lunch breaks) and does not include public holidays.
- Quotes auto-refresh every **75 seconds**. The header shows “updated X ago” and a countdown to the next poll; the manual **Refresh** button still works.
- Open is the session open. Close is the last completed session close (previous close while the market is still open). When a market is closed, Current and Close are often the same.
- Indexes are quoted as a **level**; stocks are quoted as a **price**.
- Yahoo Finance data is delayed — this is not a real-time trading system.
- Index levels are not directly comparable across markets; tick markets into the **compare chart** (rebased to 100) or use percentage returns.
- On the compare chart, **local return** is native-currency performance only; **base-currency return** includes FX. Conversion runs before rebasing. This is not labelled as realised return.
- The compare chart's **return perspective** and base currency are scoped to that chart (default USD). Picking **Local** hides the base-currency column and applies no FX. The single-asset chart stays in each asset’s native currency.
