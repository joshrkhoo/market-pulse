"""
Walk-forward validation splits for time series.

Every fold trains only on the past and tests on the next calendar block (default: one
year), then rolls forward. A gap equal to the target horizon is purged from the end
of each training set, so a training label never overlaps the test period.
See research/README.md for the reasoning.

Typical use with a model frame indexed by date:

    folds = walk_forward(features.index, min_train_years=5, gap=5)
    for fold in folds:
        model.fit(X.iloc[fold.train], y.iloc[fold.train])
        preds = model.predict(X.iloc[fold.test])
"""

from __future__ import annotations

from collections.abc import Sequence
from dataclasses import dataclass
from typing import Literal

import numpy as np
import pandas as pd

Window = Literal["expanding", "rolling"]


@dataclass(frozen=True)
class Fold:
    """One train/test split. train and test are integer positions into the dates passed in."""

    number: int
    train: np.ndarray
    test: np.ndarray
    train_start: pd.Timestamp
    train_end: pd.Timestamp
    test_start: pd.Timestamp
    test_end: pd.Timestamp


def _as_index(dates: Sequence | pd.Index) -> pd.DatetimeIndex:
    index = pd.DatetimeIndex(dates)
    if index.hasnans:
        raise ValueError("dates contain NaT")
    if not index.is_monotonic_increasing:
        raise ValueError("dates must be sorted ascending")
    if index.has_duplicates:
        raise ValueError("dates must be unique; pass one row per date (e.g. a wide frame's index)")
    return index


def walk_forward(
    dates: Sequence | pd.Index,
    *,
    min_train_years: int = 5,
    test_years: int = 1,
    window: Window = "expanding",
    train_years: int | None = None,
    gap: int = 0,
    first_test_year: int | None = None,
    last_test_year: int | None = None,
) -> list[Fold]:
    """
    Build calendar-year walk-forward folds.

    dates:           the row dates of your model frame, sorted and unique
    min_train_years: history required before the first test block
    test_years:      length of each test block in calendar years
    window:          "expanding" keeps all history; "rolling" keeps only the last train_years
    gap:             rows purged from the end of each training set. Set it to the target
                     horizon: a 5-day-ahead target needs gap=5, because the label on the last
                     training day is built from days that fall inside the test block.
    first_test_year / last_test_year: optionally restrict which years are tested
    """
    index = _as_index(dates)
    if len(index) == 0:
        return []
    if min_train_years < 1 or test_years < 1 or gap < 0:
        raise ValueError("min_train_years and test_years must be >= 1, gap must be >= 0")
    if window == "rolling":
        if train_years is None or train_years < 1:
            raise ValueError("rolling windows need train_years >= 1")
    elif window != "expanding":
        raise ValueError(f"unknown window: {window!r}")

    # First test year with at least min_train_years of history before 1 January
    earliest = index[0] + pd.DateOffset(years=min_train_years)
    start_year = earliest.year if earliest == pd.Timestamp(earliest.year, 1, 1) else earliest.year + 1
    if first_test_year is not None:
        start_year = max(start_year, first_test_year)
    end_year = index[-1].year if last_test_year is None else min(last_test_year, index[-1].year)

    positions = np.arange(len(index))
    folds: list[Fold] = []
    for year in range(start_year, end_year + 1, test_years):
        block_start = pd.Timestamp(year, 1, 1)
        block_end = pd.Timestamp(year + test_years, 1, 1)
        test = positions[(index >= block_start) & (index < block_end)]
        if len(test) == 0:
            continue

        train_mask = index < block_start
        if window == "rolling":
            train_mask &= index >= block_start - pd.DateOffset(years=train_years)
        train = positions[train_mask]
        # Purge the last `gap` rows: their labels look into the test block
        if gap:
            train = train[:-gap] if len(train) > gap else train[:0]
        if len(train) == 0:
            continue

        folds.append(
            Fold(
                number=len(folds) + 1,
                train=train,
                test=test,
                train_start=index[train[0]],
                train_end=index[train[-1]],
                test_start=index[test[0]],
                test_end=index[test[-1]],
            )
        )
    return folds


def assert_no_leakage(fold: Fold, horizon: int = 0) -> None:
    """
    Raise if a fold could leak future information into training:
    every training row, plus its `horizon` rows of label, must end before the test block.
    """
    if len(fold.train) == 0 or len(fold.test) == 0:
        raise AssertionError(f"fold {fold.number} has an empty train or test set")
    if np.intersect1d(fold.train, fold.test).size:
        raise AssertionError(f"fold {fold.number}: train and test overlap")
    last_label_row = fold.train.max() + horizon
    if last_label_row >= fold.test.min():
        raise AssertionError(
            f"fold {fold.number}: training label reaches row {last_label_row}, "
            f"test starts at row {fold.test.min()}; increase gap to at least {horizon}"
        )


def describe(folds: list[Fold]) -> pd.DataFrame:
    """One row per fold with its date ranges and sizes, for printing or plotting."""
    return pd.DataFrame(
        [
            {
                "fold": f.number,
                "train_start": f.train_start.date(),
                "train_end": f.train_end.date(),
                "test_start": f.test_start.date(),
                "test_end": f.test_end.date(),
                "n_train": len(f.train),
                "n_test": len(f.test),
            }
            for f in folds
        ]
    ).set_index("fold")
