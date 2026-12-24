"""
Volatility target and features for one ticker.

Everything is in *daily variance* units (squared log returns). Convert a variance v to
the familiar annualised volatility with sqrt(252 * v); see annualise().

Target (what we predict at the close of day t):
    y_t = mean(r_{t+1}^2, ..., r_{t+5}^2)    next week's average daily realised variance

Features (all use data up to and including day t, never later):
    har_d, har_w, har_m   log realised variance: last day, last 5 days, last 22 days (HAR)
    pk_d, pk_w, pk_m      log Parkinson variance from the daily high-low range, same windows
    vix                   log VIX-implied daily variance (market's own forecast)
    ret_d, ret_w, ret_m   log return over last 1, 5, 22 days (direction matters: falls raise vol)
    neg_d                 squared return if the last day was down, else 0 (leverage effect)
    volume_ratio          log(volume / its 22-day mean), when the ticker reports volume
"""

from __future__ import annotations

import numpy as np
import pandas as pd

TRADING_DAYS = 252
HORIZON = 5
WEEK = 5
MONTH = 22

# Floor for daily variance before taking logs: a 0.01% move. Avoids log(0) on flat days.
VARIANCE_FLOOR = 1e-8

HAR_FEATURES = ["har_d", "har_w", "har_m"]
RANGE_FEATURES = ["pk_d", "pk_w", "pk_m"]
RETURN_FEATURES = ["ret_d", "ret_w", "ret_m", "neg_d"]
ALL_FEATURES = HAR_FEATURES + RANGE_FEATURES + ["vix"] + RETURN_FEATURES + ["volume_ratio"]

# Tickers that close at the same time as the VIX (US session); others see the previous VIX close
US_TIMEZONE = "America/New_York"


def annualise(daily_variance: pd.Series | np.ndarray | float) -> pd.Series | np.ndarray | float:
    """Daily variance -> annualised volatility, e.g. 1e-4 (1% a day) -> 0.159 (15.9% a year)."""
    return np.sqrt(TRADING_DAYS * daily_variance)


def _log_var(series: pd.Series) -> pd.Series:
    return np.log(series.clip(lower=VARIANCE_FLOOR))


def parkinson_variance(high: pd.Series, low: pd.Series) -> pd.Series:
    """
    Daily variance estimated from the high-low range: (ln(H/L))^2 / (4 ln 2).
    Uses the whole day's path, so it is far less noisy than one squared close-to-close return.
    Days where high == low (common in very old index data) are treated as missing.
    """
    hl = np.log(high / low)
    return (hl**2 / (4 * np.log(2))).where(hl > 0)


def build_frame(
    prices: pd.DataFrame,
    symbol: str,
    vix_symbol: str = "^VIX",
    timezone: str = US_TIMEZONE,
    horizon: int = HORIZON,
) -> pd.DataFrame:
    """
    One row per trading day of `symbol` with every feature plus the target `y`.
    The most recent `horizon` rows have y = NaN (their future hasn't happened yet);
    they are exactly the rows we forecast from.
    """
    rows = prices[prices["symbol"] == symbol].sort_values("date").set_index("date").copy()
    if rows.empty:
        raise ValueError(f"no prices for {symbol}")

    # Prices at or below zero (WTI crude, April 2020) have no log return; treat them as missing
    for column in ["adj_close", "high", "low"]:
        rows[column] = rows[column].where(rows[column] > 0)
    r = np.log(rows["adj_close"]).diff()
    r2 = r**2
    pk = parkinson_variance(rows["high"], rows["low"])

    frame = pd.DataFrame(index=rows.index)
    frame["r"] = r
    frame["har_d"] = _log_var(r2)
    frame["har_w"] = _log_var(r2.rolling(WEEK).mean())
    frame["har_m"] = _log_var(r2.rolling(MONTH).mean())
    frame["pk_d"] = _log_var(pk)
    frame["pk_w"] = _log_var(pk.rolling(WEEK).mean())
    frame["pk_m"] = _log_var(pk.rolling(MONTH).mean())
    frame["ret_d"] = r
    frame["ret_w"] = r.rolling(WEEK).sum()
    frame["ret_m"] = r.rolling(MONTH).sum()
    frame["neg_d"] = r2.where(r < 0, 0.0)

    volume = rows["volume"].where(rows["volume"] > 0)
    frame["volume_ratio"] = np.log(volume / volume.rolling(MONTH).mean())

    vix = prices[prices["symbol"] == vix_symbol].set_index("date")["close"].sort_index()
    if not vix.empty:
        # VIX is an annualised % vol; convert to daily variance: (VIX/100)^2 / 252
        vix_var = _log_var((vix / 100) ** 2 / TRADING_DAYS)
        # Markets that close before New York only know yesterday's VIX at their close
        if timezone != US_TIMEZONE:
            vix_var = vix_var.shift(1)
        # Align on dates; carry the last known VIX across US holidays, at most a few days
        frame["vix"] = vix_var.reindex(frame.index.union(vix_var.index)).ffill(limit=3).reindex(frame.index)
    else:
        frame["vix"] = np.nan

    # Target: average daily variance over the next `horizon` days (t+1 .. t+horizon)
    frame["y"] = r2.rolling(horizon).mean().shift(-horizon)
    return frame


def usable_features(frame: pd.DataFrame, candidates: list[str] = ALL_FEATURES, max_missing: float = 0.05) -> list[str]:
    """Drop features this ticker can't support, e.g. volume for an index that reports none."""
    recent = frame[candidates].iloc[MONTH:]
    return [c for c in candidates if recent[c].isna().mean() <= max_missing]
