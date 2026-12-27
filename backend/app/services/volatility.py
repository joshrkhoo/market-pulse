import json
from pathlib import Path
from typing import TypeVar, cast

from pydantic import BaseModel

from backend.app.models import (
    BacktestResponse,
    MarketAccuracy,
    MarketAccuracyResponse,
    MarketBacktest,
    MarketBacktestFile,
    VolatilityResponse,
)

DATA_DIR = Path(__file__).resolve().parents[1] / "data"

# Written offline by `python -m research.volatility export` (and the nightly workflow)
VOLATILITY_PATH = DATA_DIR / "volatility.json"

# Written by `python -m research.volatility export-backtest` after an experiment run
BACKTEST_PATH = DATA_DIR / "backtest.json"

# Written by `python -m research.volatility backtest-markets`
MARKET_BACKTEST_PATH = DATA_DIR / "backtest_markets.json"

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


def _load_markets(path: Path) -> MarketBacktestFile | None:
    return _load(path, MarketBacktestFile, path == MARKET_BACKTEST_PATH)


"""
One market's own backtest (forecast vs actual over time), or None if it wasn't tested
"""
def load_market_backtest(symbol: str, path: Path = MARKET_BACKTEST_PATH) -> MarketBacktest | None:
    file = _load_markets(path)
    if file is None or symbol not in file.markets:
        return None
    entry = file.markets[symbol]
    return MarketBacktest(
        symbol=symbol,
        live_model=file.live_model,
        benchmark=file.benchmark,
        horizon_days=file.horizon_days,
        **entry.model_dump(),
    )


"""
Headline accuracy for every tested market, best improvement first
"""
def load_market_accuracy(path: Path = MARKET_BACKTEST_PATH) -> MarketAccuracyResponse | None:
    file = _load_markets(path)
    if file is None:
        return None
    rows = [
        MarketAccuracy(symbol=symbol, name=entry.name, test_start=entry.test_start, headline=entry.headline)
        for symbol, entry in file.markets.items()
    ]
    rows.sort(key=lambda row: row.headline.improvement_pct, reverse=True)
    return MarketAccuracyResponse(
        generated_at=file.generated_at,
        live_model=file.live_model,
        benchmark=file.benchmark,
        min_train_years=file.min_train_years,
        markets=rows,
    )
