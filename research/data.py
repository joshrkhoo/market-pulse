"""
Local daily price store for research.

Downloads daily OHLCV for every dashboard ticker once, saves it as Parquet, and
afterwards only fetches the days that are missing. See research/README.md.

Usage:
    python -m research.data update          # incremental update (first run downloads everything)
    python -m research.data update --full   # re-download all history
    python -m research.data check           # data quality report
    python -m research.data summary         # rows and date range per ticker
"""

from __future__ import annotations

import argparse
import os
import sys
from collections.abc import Callable, Iterable
from datetime import date, timedelta
from pathlib import Path

import numpy as np
import pandas as pd

DATA_DIR = Path(__file__).resolve().parent / "data"
PRICES_PATH = DATA_DIR / "prices.parquet"

# One row per (date, symbol). adj_close is split/dividend adjusted; use it for returns.
COLUMNS = ["date", "symbol", "open", "high", "low", "close", "adj_close", "volume"]

# Re-download this many calendar days before each ticker's last stored date, so
# late corrections from Yahoo overwrite stale rows and there is overlap to compare
OVERLAP_DAYS = 10

# If adj_close / close on overlapping days moved by more than this, Yahoo has
# re-adjusted history (a new dividend or split), so that ticker is re-downloaded in full
ADJUSTMENT_TOLERANCE = 1e-4

# A single-day absolute log return above this is flagged for review (about ±22%)
JUMP_THRESHOLD = 0.2

# VIX is a volatility level that routinely moves 20%+ in a day, so jumps are not suspicious
JUMP_EXEMPT = {"^VIX"}

# Calendar-day gap between consecutive rows that counts as missing data
# (long enough to skip weekends plus multi-day holidays like Lunar New Year)
MAX_GAP_DAYS = 7

# Signature for anything that returns long-format prices: (symbols, start or None) -> DataFrame
Downloader = Callable[[list[str], "date | None"], pd.DataFrame]


def default_symbols() -> list[str]:
    # The dashboard catalog is the single source of truth for the universe
    from backend.app.config import INSTRUMENTS

    return [instrument.symbol for instrument in INSTRUMENTS]


def yahoo_download(symbols: list[str], start: date | None = None) -> pd.DataFrame:
    """Fetch daily bars from Yahoo and return them in long format (see COLUMNS)."""
    import yfinance as yf

    if not symbols:
        return empty_prices()
    kwargs = {"start": start.isoformat()} if start else {"period": "max"}
    wide = yf.download(
        symbols,
        interval="1d",
        auto_adjust=False,
        actions=False,
        progress=False,
        threads=True,
        **kwargs,
    )
    if wide.empty:
        return empty_prices()
    # yfinance returns (field, ticker) columns; move tickers into rows
    long = wide.stack(level="Ticker", future_stack=True).reset_index()
    long = long.rename(
        columns={
            "Date": "date",
            "Ticker": "symbol",
            "Open": "open",
            "High": "high",
            "Low": "low",
            "Close": "close",
            "Adj Close": "adj_close",
            "Volume": "volume",
        }
    )
    return normalise(long)


def empty_prices() -> pd.DataFrame:
    return normalise(pd.DataFrame(columns=COLUMNS))


def normalise(frame: pd.DataFrame) -> pd.DataFrame:
    """Enforce column order and types, drop empty rows and duplicates, sort by symbol then date."""
    frame = frame.reindex(columns=COLUMNS).copy()
    frame["date"] = pd.to_datetime(frame["date"]).dt.tz_localize(None).dt.normalize()
    frame["symbol"] = frame["symbol"].astype(str)
    for column in COLUMNS[2:]:
        frame[column] = pd.to_numeric(frame[column], errors="coerce").astype("float64")
    # Rows with no close are days before listing or exchange holidays in a multi-ticker download
    frame = frame.dropna(subset=["close"])
    frame = frame.drop_duplicates(subset=["date", "symbol"], keep="last")
    return frame.sort_values(["symbol", "date"]).reset_index(drop=True)


def load_prices(path: Path = PRICES_PATH) -> pd.DataFrame:
    if not path.exists():
        return empty_prices()
    return normalise(pd.read_parquet(path))


def save_prices(frame: pd.DataFrame, path: Path = PRICES_PATH) -> None:
    """Write atomically: a crash mid-write never leaves a half-written store behind."""
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(".tmp")
    normalise(frame).to_parquet(tmp, index=False)
    os.replace(tmp, path)


def _adjustment_changed(old: pd.DataFrame, new: pd.DataFrame) -> bool:
    """True if Yahoo's adjustment factor (adj_close / close) differs on overlapping dates."""
    merged = old.merge(new, on="date", suffixes=("_old", "_new"))
    if merged.empty:
        return False
    old_factor = merged["adj_close_old"] / merged["close_old"]
    new_factor = merged["adj_close_new"] / merged["close_new"]
    return bool(((old_factor - new_factor).abs() > ADJUSTMENT_TOLERANCE).any())


def update_prices(
    symbols: Iterable[str] | None = None,
    path: Path = PRICES_PATH,
    full: bool = False,
    downloader: Downloader = yahoo_download,
    today: date | None = None,
) -> tuple[pd.DataFrame, dict[str, list[str]]]:
    """
    Bring the store up to date and return (prices, report).

    - New tickers (or full=True) download their whole history.
    - Existing tickers fetch from OVERLAP_DAYS before their last stored date.
    - If the overlap shows Yahoo re-adjusted history, that ticker is re-downloaded in full.
    - Rows dated today or later are dropped, since that session may still be trading.
    report lists which symbols took each path.
    """
    symbols = list(symbols) if symbols is not None else default_symbols()
    today = today or date.today()
    existing = empty_prices() if full else load_prices(path)
    last_dates = existing.groupby("symbol")["date"].max()

    new_symbols = [s for s in symbols if s not in last_dates.index]
    known = [s for s in symbols if s in last_dates.index]
    report: dict[str, list[str]] = {"full": list(new_symbols), "incremental": [], "readjusted": []}

    frames = [existing[~existing["symbol"].isin(symbols)]]
    if new_symbols:
        frames.append(downloader(new_symbols, None))

    if known:
        # One batched request from the earliest needed start; extra rows are deduplicated below
        start = min(last_dates[known]).date() - timedelta(days=OVERLAP_DAYS)
        if start < today:
            fresh = downloader(known, start)
        else:
            fresh = empty_prices()
        readjusted = []
        for symbol in known:
            old_rows = existing[existing["symbol"] == symbol]
            new_rows = fresh[fresh["symbol"] == symbol]
            if _adjustment_changed(old_rows, new_rows):
                readjusted.append(symbol)
            else:
                frames.append(old_rows)
                frames.append(new_rows)
                report["incremental"].append(symbol)
        if readjusted:
            frames.append(downloader(readjusted, None))
            report["readjusted"] = readjusted

    # Later frames win on duplicate (date, symbol), so fresh rows replace stale ones
    prices = normalise(pd.concat([f for f in frames if not f.empty] or [empty_prices()]))
    # Today's bar may be a session still in progress; keep completed days only
    prices = prices[prices["date"] < pd.Timestamp(today)].reset_index(drop=True)
    save_prices(prices, path)
    return prices, report


def check_quality(prices: pd.DataFrame) -> pd.DataFrame:
    """
    Flag suspicious rows without changing anything. Returns (symbol, date, issue, detail).
    Flags are prompts to look, not automatic deletions: a 20% day can be real (March 2020).
    """
    issues: list[dict[str, object]] = []

    def flag(rows: pd.DataFrame, issue: str, detail: pd.Series | str) -> None:
        details = detail if isinstance(detail, pd.Series) else pd.Series(detail, index=rows.index)
        for (_, row), text in zip(rows.iterrows(), details):
            issues.append({"symbol": row["symbol"], "date": row["date"], "issue": issue, "detail": text})

    duplicated = prices[prices.duplicated(subset=["date", "symbol"], keep=False)]
    flag(duplicated, "duplicate", "repeated (date, symbol)")

    price_cols = ["open", "high", "low", "close", "adj_close"]
    nonpositive = prices[(prices[price_cols] <= 0).any(axis=1)]
    flag(nonpositive, "non_positive_price", "a price field is <= 0")

    bad_range = prices[prices["high"] < prices["low"]]
    flag(bad_range, "high_below_low", "high < low")

    for symbol, rows in prices.sort_values("date").groupby("symbol"):
        if symbol not in JUMP_EXEMPT:
            rets = np.log(rows["adj_close"]).diff()
            jumps = rows[rets.abs() > JUMP_THRESHOLD]
            flag(jumps, "large_move", rets[jumps.index].map(lambda r: f"log return {r:+.3f}"))

        gaps = rows["date"].diff().dt.days
        gapped = rows[gaps > MAX_GAP_DAYS]
        flag(gapped, "gap", gaps[gapped.index].map(lambda d: f"{int(d)} days since previous row"))

        # Indices often report zero volume by design, so only check tradable tickers
        if not symbol.startswith("^"):
            flag(rows[rows["volume"] == 0], "zero_volume", "volume is 0")

    report = pd.DataFrame(issues, columns=["symbol", "date", "issue", "detail"])
    return report.sort_values(["symbol", "date"]).reset_index(drop=True)


def log_returns(prices: pd.DataFrame, column: str = "adj_close") -> pd.DataFrame:
    """
    Daily log returns r_t = ln(P_t / P_{t-1}), wide format (dates x symbols).

    Each ticker's return is computed over its own trading days *before* aligning, so
    a holiday in one market leaves a NaN on that date instead of breaking the next
    return. Missing values stay NaN; they are never filled with 0.
    """
    ordered = prices.sort_values(["symbol", "date"])
    # A price at or below zero (WTI crude, April 2020) has no log; its returns stay NaN
    rets = np.log(ordered[column].where(ordered[column] > 0)).groupby(ordered["symbol"]).diff()
    long = ordered.assign(ret=rets).dropna(subset=["ret"])
    wide = long.pivot(index="date", columns="symbol", values="ret")
    wide.columns.name = None
    return wide.sort_index()


def summary(prices: pd.DataFrame) -> pd.DataFrame:
    grouped = prices.groupby("symbol")["date"]
    return pd.DataFrame({"rows": grouped.size(), "first": grouped.min(), "last": grouped.max()})


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Market Pulse research price store")
    sub = parser.add_subparsers(dest="command", required=True)
    update_cmd = sub.add_parser("update", help="download new days (everything on first run)")
    update_cmd.add_argument("--full", action="store_true", help="re-download all history")
    sub.add_parser("check", help="print the data quality report")
    sub.add_parser("summary", help="rows and date range per ticker")
    args = parser.parse_args(argv)

    pd.set_option("display.width", 120)
    if args.command == "update":
        prices, report = update_prices(full=args.full)
        print(f"Stored {len(prices):,} rows for {prices['symbol'].nunique()} tickers at {PRICES_PATH}")
        for kind, symbols in report.items():
            if symbols:
                print(f"  {kind}: {len(symbols)} ({', '.join(symbols[:8])}{', …' if len(symbols) > 8 else ''})")
    elif args.command == "check":
        report = check_quality(load_prices())
        if report.empty:
            print("No issues found.")
        else:
            print(report.groupby("issue").size().to_string(), "\n")
            print(report.to_string(index=False, max_rows=60))
    elif args.command == "summary":
        print(summary(load_prices()).to_string())
    return 0


if __name__ == "__main__":
    # Allow `python research/data.py` as well as `python -m research.data`
    sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
    raise SystemExit(main())
