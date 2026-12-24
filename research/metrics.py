"""
Scoring for variance forecasts.

QLIKE is the primary loss. It is the standard choice for comparing volatility forecasts
because it stays reliable when the "actual" variance is itself a noisy estimate
(Patton, 2011), and it punishes under-predicting risk more than over-predicting it.
"""

from __future__ import annotations

import math

import numpy as np

from research.features import TRADING_DAYS, VARIANCE_FLOOR


def _clean(actual, forecast) -> tuple[np.ndarray, np.ndarray]:
    a = np.clip(np.asarray(actual, dtype=float), VARIANCE_FLOOR, None)
    f = np.clip(np.asarray(forecast, dtype=float), VARIANCE_FLOOR, None)
    return a, f


def qlike_losses(actual, forecast) -> np.ndarray:
    """Per-row QLIKE: a/f - ln(a/f) - 1. Zero for a perfect forecast, always >= 0."""
    a, f = _clean(actual, forecast)
    ratio = a / f
    return ratio - np.log(ratio) - 1


def qlike(actual, forecast) -> float:
    return float(np.mean(qlike_losses(actual, forecast)))


def mse(actual, forecast) -> float:
    """Mean squared error in variance units. Dominated by a handful of crisis weeks."""
    a, f = _clean(actual, forecast)
    return float(np.mean((a - f) ** 2))


def rmse_vol(actual, forecast) -> float:
    """RMSE in annualised volatility points, e.g. 0.04 = forecasts off by 4 vol points on average."""
    a, f = _clean(actual, forecast)
    return float(np.sqrt(np.mean((np.sqrt(TRADING_DAYS * a) - np.sqrt(TRADING_DAYS * f)) ** 2)))


def diebold_mariano(losses_a, losses_b, lag: int = 4) -> tuple[float, float]:
    """
    Is model A's average loss different from model B's? Returns (statistic, two-sided p-value).
    Negative statistic = A has lower loss. Uses a Newey-West variance with `lag` lags,
    because 5-day targets overlap, so consecutive loss differences are correlated.
    """
    d = np.asarray(losses_a, dtype=float) - np.asarray(losses_b, dtype=float)
    d = d[~np.isnan(d)]
    n = len(d)
    if n < 2:
        return math.nan, math.nan
    centred = d - d.mean()
    long_run_var = np.dot(centred, centred) / n
    for k in range(1, min(lag, n - 1) + 1):
        weight = 1 - k / (lag + 1)
        long_run_var += 2 * weight * np.dot(centred[k:], centred[:-k]) / n
    if long_run_var <= 0:
        return math.nan, math.nan
    stat = d.mean() / math.sqrt(long_run_var / n)
    p_value = math.erfc(abs(stat) / math.sqrt(2))
    return float(stat), float(p_value)
