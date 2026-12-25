import json
from pathlib import Path
from typing import TypeVar, cast

from pydantic import BaseModel

from backend.app.models import BacktestResponse, VolatilityResponse

DATA_DIR = Path(__file__).resolve().parents[1] / "data"

# Written offline by `python -m research.volatility export` (and the nightly workflow)
VOLATILITY_PATH = DATA_DIR / "volatility.json"

# Written by `python -m research.volatility export-backtest` after an experiment run
BACKTEST_PATH = DATA_DIR / "backtest.json"

Model = TypeVar("Model", bound=BaseModel)

# path -> (mtime, parsed response); only the default files are cached
_cache: dict[Path, tuple[float, BaseModel]] = {}


"""
Load a precomputed JSON file into its response model.
Re-reads the file only when it changes on disk; models are never fitted inside a request.
Returns None if the file hasn't been exported yet.
"""
def _load(path: Path, model: type[Model], cacheable: bool) -> Model | None:
    if not path.exists():
        return None
    mtime = path.stat().st_mtime
    cached = _cache.get(path)
    if cacheable and cached is not None and cached[0] == mtime:
        return cast(Model, cached[1])
    response = model.model_validate(json.loads(path.read_text()))
    if cacheable:
        _cache[path] = (mtime, response)
    return response


"""
Next-week volatility forecasts for every published ticker
"""
def load_volatility(path: Path = VOLATILITY_PATH) -> VolatilityResponse | None:
    return _load(path, VolatilityResponse, path == VOLATILITY_PATH)


"""
Walk-forward backtest results behind the forecasts (S&P 500)
"""
def load_backtest(path: Path = BACKTEST_PATH) -> BacktestResponse | None:
    return _load(path, BacktestResponse, path == BACKTEST_PATH)
