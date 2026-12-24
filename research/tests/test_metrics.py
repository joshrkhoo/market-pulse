import numpy as np
import pytest

from research import metrics


def test_qlike_is_zero_for_perfect_forecast():
    a = np.array([1e-4, 2e-4, 5e-4])
    assert metrics.qlike(a, a) == pytest.approx(0)


def test_qlike_punishes_under_prediction_more():
    a = np.full(10, 1e-4)
    under = metrics.qlike(a, a / 2)
    over = metrics.qlike(a, a * 2)
    assert under > over > 0


def test_rmse_vol_in_annualised_points():
    a = np.full(5, 0.01**2)
    f = np.full(5, 0.02**2)
    assert metrics.rmse_vol(a, f) == pytest.approx(np.sqrt(252) * 0.01)


def test_diebold_mariano_detects_a_clearly_better_model():
    rng = np.random.default_rng(1)
    good = rng.exponential(1.0, 2000)
    bad = good + 0.3 + rng.normal(0, 0.1, 2000)
    stat, p = metrics.diebold_mariano(good, bad)
    assert stat < 0
    assert p < 0.01


def test_diebold_mariano_no_difference():
    rng = np.random.default_rng(2)
    a = rng.exponential(1.0, 2000)
    b = rng.permutation(a)
    _, p = metrics.diebold_mariano(a, b)
    assert p > 0.05
