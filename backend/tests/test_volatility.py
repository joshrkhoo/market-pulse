import json

from fastapi.testclient import TestClient

from backend.app.main import app
from backend.app.services.volatility import VOLATILITY_PATH, load_volatility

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
