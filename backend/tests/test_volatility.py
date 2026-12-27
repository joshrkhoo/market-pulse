import json

from fastapi.testclient import TestClient

from backend.app.main import app
from backend.app.services.volatility import (
    VOLATILITY_PATH,
    load_backtest,
    load_market_accuracy,
    load_market_backtest,
    load_volatility,
)

client = TestClient(app)


def test_volatility_endpoint_serves_exported_forecasts():
    response = client.get("/api/volatility")
    assert response.status_code == 200
    body = response.json()
    assert body["horizon_days"] == 5
    assert "^GSPC" in body["markets"]
    spx = body["markets"]["^GSPC"]
    assert 0 < spx["forecast_vol_1w"] < 2
    assert set(spx) == {"as_of", "realised_vol_1w", "realised_vol_1m", "forecast_vol_1w"}


def test_committed_forecast_file_is_valid():
    payload = json.loads(VOLATILITY_PATH.read_text())
    assert load_volatility() is not None
    assert len(payload["markets"]) > 0


def test_missing_file_returns_none(tmp_path):
    assert load_volatility(tmp_path / "missing.json") is None


def test_backtest_endpoint_serves_exported_results():
    response = client.get("/api/volatility/backtest")
    assert response.status_code == 200
    body = response.json()
    assert body["symbol"] == "^GSPC"
    assert body["live_model"] == "Ridge"
    assert body["headline"]["years"] == len(body["yearly"])
    assert {model["name"] for model in body["models"]} >= {"Ridge", "HAR"}
    point = body["crash"][0]
    assert {"date", "actual", "HAR", "Ridge"} <= set(point)


def test_missing_backtest_returns_none(tmp_path):
    assert load_backtest(tmp_path / "missing.json") is None


def test_market_backtest_endpoint_serves_one_market():
    response = client.get("/api/volatility/market", params={"symbol": "^GSPC"})
    assert response.status_code == 200
    body = response.json()
    assert body["symbol"] == "^GSPC"
    assert body["columns"] == ["date", "actual", "HAR", "Ridge"]
    assert len(body["rows"][0]) == len(body["columns"])
    assert body["rows"][0][0] < body["rows"][-1][0]


def test_market_backtest_unknown_symbol_is_404():
    assert client.get("/api/volatility/market", params={"symbol": "NOPE"}).status_code == 404


def test_accuracy_lists_markets_best_first():
    response = client.get("/api/volatility/accuracy")
    assert response.status_code == 200
    gains = [row["headline"]["improvement_pct"] for row in response.json()["markets"]]
    assert len(gains) > 1
    assert gains == sorted(gains, reverse=True)


def test_missing_market_backtests_return_none(tmp_path):
    assert load_market_backtest("^GSPC", tmp_path / "missing.json") is None
    assert load_market_accuracy(tmp_path / "missing.json") is None
