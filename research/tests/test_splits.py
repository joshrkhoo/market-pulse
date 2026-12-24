import numpy as np
import pandas as pd
import pytest

from research.splits import Fold, assert_no_leakage, describe, walk_forward

# Business days 2000-01-03 .. 2012-12-31: 13 calendar years
DATES = pd.bdate_range("2000-01-01", "2012-12-31")


def test_every_fold_trains_strictly_before_it_tests():
    for fold in walk_forward(DATES, min_train_years=5):
        assert DATES[fold.train].max() < DATES[fold.test].min()


def test_first_test_year_waits_for_min_history():
    folds = walk_forward(DATES, min_train_years=5)
    # Data starts 2000-01-03, so 5 full years are only available before 2006-01-01
    assert folds[0].test_start.year == 2006
    assert folds[-1].test_start.year == 2012
    assert len(folds) == 7


def test_test_blocks_are_whole_calendar_years_and_do_not_overlap():
    folds = walk_forward(DATES, min_train_years=5)
    for fold in folds:
        years = set(DATES[fold.test].year)
        assert len(years) == 1
    all_test = np.concatenate([f.test for f in folds])
    assert len(all_test) == len(set(all_test))


def test_expanding_window_grows_each_fold():
    sizes = [len(f.train) for f in walk_forward(DATES, min_train_years=5)]
    assert sizes == sorted(sizes)
    assert len(set(sizes)) == len(sizes)


def test_rolling_window_keeps_only_recent_history():
    folds = walk_forward(DATES, min_train_years=5, window="rolling", train_years=3)
    for fold in folds:
        # The window is measured back from 1 January of the test year
        block_start = pd.Timestamp(fold.test_start.year, 1, 1)
        assert fold.train_start >= block_start - pd.DateOffset(years=3)
    # Roughly constant size: 3 years of business days give or take a few
    sizes = [len(f.train) for f in folds]
    assert max(sizes) - min(sizes) < 10


@pytest.mark.parametrize("horizon", [1, 5, 21])
def test_gap_purges_labels_that_reach_into_the_test_block(horizon):
    for fold in walk_forward(DATES, min_train_years=5, gap=horizon):
        assert_no_leakage(fold, horizon=horizon)
        # Exactly `horizon` rows sit between training and testing
        assert fold.test.min() - fold.train.max() - 1 == horizon


def test_missing_gap_is_caught():
    fold = walk_forward(DATES, min_train_years=5, gap=0)[0]
    with pytest.raises(AssertionError, match="increase gap"):
        assert_no_leakage(fold, horizon=5)


def test_overlapping_train_and_test_is_caught():
    fold = Fold(1, np.array([0, 1, 2]), np.array([2, 3]), *[pd.Timestamp("2000-01-01")] * 4)
    with pytest.raises(AssertionError, match="overlap"):
        assert_no_leakage(fold)


def test_multi_year_test_blocks():
    folds = walk_forward(DATES, min_train_years=5, test_years=2)
    assert [f.test_start.year for f in folds] == [2006, 2008, 2010, 2012]


def test_restricting_test_years():
    folds = walk_forward(DATES, min_train_years=5, first_test_year=2009, last_test_year=2010)
    assert [f.test_start.year for f in folds] == [2009, 2010]


@pytest.mark.parametrize(
    "dates",
    [
        DATES[::-1],
        DATES.append(DATES[:1]),
    ],
    ids=["unsorted", "duplicates"],
)
def test_rejects_bad_dates(dates):
    with pytest.raises(ValueError):
        walk_forward(dates)


def test_rolling_requires_train_years():
    with pytest.raises(ValueError):
        walk_forward(DATES, window="rolling")


def test_describe_has_one_row_per_fold():
    folds = walk_forward(DATES, min_train_years=5)
    table = describe(folds)
    assert len(table) == len(folds)
    assert (table["n_test"] > 200).all()
