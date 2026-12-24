import numpy as np
import pandas as pd
import pytest

from research import features as F


def _prices(symbol: str, closes, dates=None, high_mult=1.01, low_mult=0.99, volume=1e6):
    closes = np.asarray(closes, dtype=float)
    dates = dates if dates is not None else pd.bdate_range("2020-01-01", periods=len(closes))
    return pd.DataFrame(
        {
            "date": dates,
            "symbol": symbol,
            "open": closes,
            "high": closes * high_mult,
            "low": closes * low_mult,
            "close": closes,
            "adj_close": closes,
            "volume": volume,
        }
    )


def _random_walk(n=120, seed=0):
    rng = np.random.default_rng(seed)
    return 100 * np.exp(np.cumsum(rng.normal(0, 0.01, n)))


def test_target_is_mean_of_next_five_squared_returns():
    closes = _random_walk()
    frame = F.build_frame(_prices("AAA", closes), "AAA", vix_symbol="NONE")
    r = np.log(closes[1:] / closes[:-1])
    # Row t (positional, t >= 1) has return r[t-1]; its target uses r[t .. t+4]
    t = 30
    assert frame["y"].iloc[t] == pytest.approx(np.mean(r[t : t + 5] ** 2))


def test_last_horizon_rows_have_no_target():
    frame = F.build_frame(_prices("AAA", _random_walk()), "AAA", vix_symbol="NONE")
    assert frame["y"].iloc[-F.HORIZON :].isna().all()
    assert frame["y"].iloc[-F.HORIZON - 1 :].notna().sum() == 1


def test_features_do_not_use_the_future():
    # Changing prices after day t must not change any feature on day t
    closes = _random_walk()
    shocked = closes.copy()
    shocked[80:] *= 1.5
    a = F.build_frame(_prices("AAA", closes), "AAA", vix_symbol="NONE")
    b = F.build_frame(_prices("AAA", shocked), "AAA", vix_symbol="NONE")
    cols = [c for c in F.ALL_FEATURES if c != "vix"]
    pd.testing.assert_frame_equal(a[cols].iloc[:80], b[cols].iloc[:80])


def test_parkinson_matches_formula_and_ignores_flat_ranges():
    high = pd.Series([102.0, 100.0])
    low = pd.Series([98.0, 100.0])
    pk = F.parkinson_variance(high, low)
    assert pk.iloc[0] == pytest.approx(np.log(102 / 98) ** 2 / (4 * np.log(2)))
    assert np.isnan(pk.iloc[1])


def test_vix_is_converted_to_daily_variance():
    dates = pd.bdate_range("2020-01-01", periods=40)
    prices = pd.concat([_prices("AAA", _random_walk(40), dates), _prices("^VIX", np.full(40, 16.0), dates)])
    frame = F.build_frame(prices, "AAA")
    assert np.exp(frame["vix"].iloc[-1]) == pytest.approx(0.16**2 / 252)


def test_non_us_markets_see_previous_vix_close():
    dates = pd.bdate_range("2020-01-01", periods=40)
    vix = np.arange(10.0, 50.0)
    prices = pd.concat([_prices("NKY", _random_walk(40), dates), _prices("^VIX", vix, dates)])
    us = F.build_frame(prices, "NKY")
    tokyo = F.build_frame(prices, "NKY", timezone="Asia/Tokyo")
    assert tokyo["vix"].iloc[20] == pytest.approx(us["vix"].iloc[19])


def test_annualise():
    assert F.annualise(1e-4) == pytest.approx(np.sqrt(252) * 0.01)


def test_usable_features_drops_missing_volume():
    frame = F.build_frame(_prices("^IDX", _random_walk(), volume=0.0), "^IDX", vix_symbol="NONE")
    usable = F.usable_features(frame)
    assert "volume_ratio" not in usable
    assert "vix" not in usable
    assert set(F.HAR_FEATURES) <= set(usable)


def test_non_positive_prices_become_missing_not_inf():
    # WTI crude closed at -37.63 on 20 April 2020; its log return doesn't exist
    closes = _random_walk(80)
    closes[40] = -37.63
    frame = F.build_frame(_prices("OIL", closes), "OIL", vix_symbol="NONE")
    numeric = frame.drop(columns=["vix"]).to_numpy()
    assert not np.isinf(numeric).any()
    assert frame["r"].iloc[40:42].isna().all()
    assert frame["r"].iloc[45:].notna().all()
