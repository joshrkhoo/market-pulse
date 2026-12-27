import numpy as np
import pandas as pd

from research.volatility import backtest_payload, market_payload


def _fake_experiment():
    days = pd.bdate_range("2019-06-03", "2021-06-30")
    rng = np.random.default_rng(0)
    actual = rng.uniform(0.5e-4, 2e-4, len(days))
    predictions = pd.DataFrame(
        {"fold": 1, "actual": actual, "HAR": actual * 1.3, "Ridge": actual * 1.1},
        index=days,
    )
    summary = pd.DataFrame(
        {
            "qlike": [0.30, 0.40],
            "vs_benchmark_pct": [-25.0, 0.0],
            "rmse_vol_pts": [5.0, 6.0],
            "mse_x1e8": [1.0, 1.2],
            "dm_stat": [-4.0, np.nan],
            "dm_p": [0.001, np.nan],
            "years_beating_benchmark": [3, 0],
            "years": [3, 3],
        },
        index=pd.Index(["Ridge", "HAR"], name="model"),
    )
    yearly = pd.DataFrame(
        {"HAR": [0.4, 0.5, 0.4, 0.45], "Ridge": [0.3, 0.4, 0.2, 0.3]},
        index=["2019", "2020", "2021", "All"],
    )
    return summary, yearly, predictions


def test_backtest_payload_headline_and_tables():
    summary, yearly, predictions = _fake_experiment()
    payload = backtest_payload(summary, yearly, predictions)
    assert payload["headline"]["improvement_pct"] == 25.0
    assert payload["headline"]["years_beating_benchmark"] == 3
    assert [model["name"] for model in payload["models"]] == ["Ridge", "HAR"]
    assert payload["models"][1]["dm_p"] is None
    # The "All" row is a summary, not a test year
    assert [year["year"] for year in payload["yearly"]] == [2019, 2020, 2021]
    assert payload["yearly"][0]["improvement_pct"] == 25.0
    assert payload["forecasts"] == len(predictions)


def test_backtest_payload_series_are_annualised_percent():
    summary, yearly, predictions = _fake_experiment()
    payload = backtest_payload(summary, yearly, predictions)
    assert payload["crash"][0]["date"].startswith("2020-01")
    assert payload["crash"][-1]["date"] <= "2020-08-31"
    assert len(payload["recent"]) == 252
    point = payload["crash"][0]
    # 0.5e-4..2e-4 daily variance is roughly 11%..22% a year
    assert 10 < point["actual"] < 23
    assert point["HAR"] > point["Ridge"] > point["actual"]


def test_market_payload_samples_old_rows_weekly_and_keeps_last_year_daily():
    _, _, predictions = _fake_experiment()
    predictions["Naive"] = predictions["actual"] * 1.5
    payload = market_payload(predictions)
    assert payload["columns"] == ["date", "actual", "HAR", "Ridge"]
    older = len(predictions) - 252
    assert len(payload["rows"]) == len(range(0, older, 5)) + 252
    assert payload["rows"][-1][0] == predictions.index[-1].date().isoformat()
    # Ridge tracks actual more closely than HAR in the fake data, so it should score better
    assert payload["headline"]["improvement_pct"] > 0
    date, actual, har, ridge = payload["rows"][0]
    assert har > ridge > actual
