"""
Walk-forward evaluation: every model sees exactly the same folds, rows and targets.
"""

from __future__ import annotations

from collections.abc import Callable

import numpy as np
import pandas as pd

from research import metrics
from research.splits import Fold, assert_no_leakage

ModelFactory = Callable[[], object]


def walk_forward_predictions(
    frame: pd.DataFrame,
    factories: dict[str, ModelFactory],
    folds: list[Fold],
    horizon: int,
) -> pd.DataFrame:
    """
    Fit a fresh copy of each model on every fold's training rows and forecast its test rows.
    Returns one row per test date: fold, actual target, and one forecast column per model.
    """
    parts = []
    for fold in folds:
        assert_no_leakage(fold, horizon=horizon)
        train = frame.iloc[fold.train]
        test = frame.iloc[fold.test]
        out = pd.DataFrame({"fold": fold.number, "actual": test["y"]}, index=test.index)
        for name, make in factories.items():
            model = make()
            model.fit(train, train["y"])
            out[name] = model.predict(test)
        parts.append(out)
    return pd.concat(parts)


def yearly_qlike(predictions: pd.DataFrame, models: list[str]) -> pd.DataFrame:
    """QLIKE for each model in each test year, plus the whole period. Lower is better."""
    by_year = predictions.groupby(predictions.index.year).apply(
        lambda g: pd.Series({m: metrics.qlike(g["actual"], g[m]) for m in models})
    )
    by_year.index.name = "year"
    overall = pd.DataFrame([{m: metrics.qlike(predictions["actual"], predictions[m]) for m in models}], index=["All"])
    return pd.concat([by_year, overall])


def summary(predictions: pd.DataFrame, models: list[str], benchmark: str = "HAR") -> pd.DataFrame:
    """
    One row per model: QLIKE, MSE, RMSE in vol points, Diebold-Mariano test against the
    benchmark, and how many test years the model beat the benchmark on QLIKE.
    """
    actual = predictions["actual"]
    yearly = yearly_qlike(predictions, models).drop(index="All")
    bench_losses = metrics.qlike_losses(actual, predictions[benchmark])
    rows = []
    for m in models:
        losses = metrics.qlike_losses(actual, predictions[m])
        stat, p = (np.nan, np.nan) if m == benchmark else metrics.diebold_mariano(losses, bench_losses)
        rows.append(
            {
                "model": m,
                "qlike": losses.mean(),
                "vs_benchmark_pct": 100 * (losses.mean() / bench_losses.mean() - 1),
                "rmse_vol_pts": 100 * metrics.rmse_vol(actual, predictions[m]),
                "mse_x1e8": 1e8 * metrics.mse(actual, predictions[m]),
                "dm_stat": stat,
                "dm_p": p,
                "years_beating_benchmark": int((yearly[m] < yearly[benchmark]).sum()),
                "years": len(yearly),
            }
        )
    return pd.DataFrame(rows).set_index("model").sort_values("qlike")
