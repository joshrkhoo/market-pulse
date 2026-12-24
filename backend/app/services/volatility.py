import json
from pathlib import Path

from backend.app.models import VolatilityResponse

# Written offline by `python -m research.volatility export` (and the nightly workflow)
VOLATILITY_PATH = Path(__file__).resolve().parents[1] / "data" / "volatility.json"

_cached: tuple[float, VolatilityResponse] | None = None


"""
Load the precomputed next-week volatility forecasts.
Re-reads the file only when it changes on disk; models are never fitted inside a request.
Returns None if no forecasts have been exported yet.
"""
def load_volatility(path: Path = VOLATILITY_PATH) -> VolatilityResponse | None:
    global _cached
    if not path.exists():
        return None
    mtime = path.stat().st_mtime
    if _cached is not None and _cached[0] == mtime and path == VOLATILITY_PATH:
        return _cached[1]
    response = VolatilityResponse.model_validate(json.loads(path.read_text()))
    if path == VOLATILITY_PATH:
        _cached = (mtime, response)
    return response
