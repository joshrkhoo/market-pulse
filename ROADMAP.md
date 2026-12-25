# Roadmap / backlog

Features intentionally deferred. Stage 1 of the compare feature is already implemented
(click-for-detail, + to compare, chip legend, 6-asset cap, stable colors,
and the Local vs base-currency return perspective).

## Compare feature — later stages

- ~~**Search / filter**~~ for the market list — done: watchlist search (`/`) plus category chips.
  - **Search-and-add** — add instruments to the dashboard directly from the search feature,
    not just filter the existing list. Needs durable storage for the added set (see DB below),
    and a source for each new instrument's metadata (name, currency, timezone, sessions, kind).
  - **Filter by category / curated lists** — narrow the table to a specific type or list
    (e.g. just indices, just stocks, just bitcoin/crypto) instead of the whole universe.
- **Watchlists / saved compare presets** — save a named compare set and reload it.
- **Persist selection** across reloads (URL query params and/or localStorage) so the
  compare set, period, and perspective survive a refresh and are shareable via link.
- **Stock-vs-benchmark mode** — a dedicated view for "how did this stock do vs an index?"
  (e.g. relative performance / spread, not just overlaid rebased lines).
- **Display currency for the overview table** — right now currency only affects the compare
  chart; let the main table optionally show quotes in a chosen display currency (cosmetic,
  separate from the analytical return perspective).

## Broader backlog

- ~~**Expand the instrument universe**~~ — done: 84 tickers (9 indices, 11 sector ETFs,
  7 cross-asset, 13 commodity futures, 14 AI, 7 robotics, 23 other large caps).
  ~~Filter by category~~ also done.

## Analytics (next)

- ~~**Data foundation**~~ — done: `research/data.py` (Parquet price store) and
  `research/splits.py` (walk-forward with purge gap). See `research/README.md`.
- ~~**Volatility forecaster**~~ — done: six models walk-forward tested on the S&P 500 (Ridge
  −18% QLIKE vs HAR, 20/21 years), live Ridge forecasts in the table, refreshed nightly by a
  GitHub Action.
- **Regime detector** — rolling PCA on the sector ETFs (PC1 variance share), Mahalanobis
  turbulence, clustered into regimes; show the current regime as a header badge.
- Compute these offline / nightly and serve results; keep model fitting out of the request path.
- Per-region implied vol (VSTOXX, VXJ) for non-US volatility forecasts; feed regime labels
  into the volatility model.
- **DB setup for market config** — move the instrument catalog (today the hard-coded tuples in
  `config.py`) into a database so instruments can be added/edited without a code change or
  redeploy. Stores catalog/metadata only; live quotes still come from Yahoo each poll, so no
  per-75s writes.
- **Auth / per-user dashboards** *(much later)* — user accounts with each user's own saved
  markets/watchlists. Only one user for now (me), so this is deferred; likely one shared DB with
  a user_id column rather than separate DBs per user.
