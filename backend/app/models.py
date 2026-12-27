from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field

"""
A type for the period
This is used to store the period for the market history response
"""
Period = Literal["1D", "1W", "1M", "3M", "6M", "YTD", "1Y", "5Y", "MAX"]


"""
Investor return perspective for the comparison chart:
- "local": each series rebased in its own native currency (no FX applied)
- "base": convert into the selected base currency first, then rebase (price move + FX move)
"""
Perspective = Literal["local", "base"]

# Indexes quote a level; stocks and ETFs quote a price
AssetKind = Literal["index", "stock", "etf", "future"]

# Dashboard group for the category filter
Category = Literal["index", "sector", "cross_asset", "commodity", "ai", "robotics", "stock"]


"""
A model for the market snapshot
This is used to store the market snapshot for the markets response
A market snapshot is a single ticker at a given time.
Indexes expose a current *level*; stocks expose a current *price*.
Both include session open, last completed close, and session status.
"""
class MarketSnapshot(BaseModel):
    symbol: str
    name: str
    region: str
    currency: str
    timezone: str
    kind: AssetKind = "index"
    category: Category = "index"
    last: float | None = Field(
        None, description="Current delayed quote (index level or stock price)"
    )
    open: float | None = Field(None, description="Session open")
    close: float | None = Field(
        None, description="Last completed session close (previous close while the market is open)"
    )
    daily_return_pct: float | None = Field(
        None, description="Percentage change vs prior trading close"
    )
    is_open: bool = False
    session_note: str = "Closed"
    updated_at: datetime | None = None
    error: str | None = None

"""
A model for the markets response
This is used to store the markets response
A markets response is a list of market snapshots
"""
class MarketsResponse(BaseModel):
    markets: list[MarketSnapshot]
    fetched_at: datetime


"""
A model for the price point
This is used to store the price point for the market history response
A price point is a single price at a given time
"""
class PricePoint(BaseModel):
    timestamp: datetime
    close: float


"""
A model for the market history response
This is used to store the market history response
A market history response is a list of price points
"""
class MarketHistoryResponse(BaseModel):
    symbol: str
    name: str
    kind: AssetKind = "index"
    period: Period
    currency: str
    points: list[PricePoint]
    fetched_at: datetime
    error: str | None = None


class HealthResponse(BaseModel):
    status: str


"""
A single rebased point on the multi-asset comparison chart (starts at 100)
"""
class ComparisonPoint(BaseModel):
    timestamp: datetime
    rebased: float


"""
One asset in a base-currency comparison: local vs base window returns + rebased path
"""
class ComparisonSeries(BaseModel):
    symbol: str
    name: str
    kind: AssetKind = "index"
    native_currency: str
    local_return_pct: float | None = Field(
        None, description="Window return in the asset native currency (no FX)"
    )
    base_return_pct: float | None = Field(
        None, description="Window return after converting into the selected base currency"
    )
    points: list[ComparisonPoint]
    error: str | None = None


"""
Multi-asset comparison response. Chart series are rebased to 100.
perspective="base" rebases in base_currency (price + FX); "local" rebases each in its own currency.
"""
class ComparisonResponse(BaseModel):
    base_currency: str
    perspective: Perspective = "base"
    period: Period
    series: list[ComparisonSeries]
    fetched_at: datetime
    error: str | None = None


"""
Next-week volatility forecast for one ticker, produced offline by the research pipeline.
Volatilities are annualised decimals (0.18 = 18%).
"""
class VolatilityForecast(BaseModel):
    as_of: str = Field(..., description="Last trading day the forecast uses (YYYY-MM-DD)")
    realised_vol_1w: float = Field(..., description="Annualised realised volatility over the last 5 days")
    realised_vol_1m: float = Field(..., description="Annualised realised volatility over the last 22 days")
    forecast_vol_1w: float = Field(..., description="Annualised volatility forecast for the next 5 days")


"""
All published volatility forecasts, keyed by Yahoo symbol
"""
class VolatilityResponse(BaseModel):
    generated_at: datetime
    model: str
    horizon_days: int
    markets: dict[str, VolatilityForecast]


"""
One model's out-of-sample scores in the walk-forward backtest
"""
class BacktestModel(BaseModel):
    name: str
    qlike: float = Field(..., description="Mean QLIKE loss (lower is better)")
    vs_benchmark_pct: float = Field(..., description="QLIKE vs the benchmark in % (negative is better)")
    rmse_vol_pts: float = Field(..., description="RMSE of annualised volatility, in vol points")
    dm_p: float | None = Field(None, description="Diebold-Mariano p-value vs the benchmark")
    years_beating_benchmark: int


class BacktestYear(BaseModel):
    year: int
    qlike: dict[str, float]
    improvement_pct: float = Field(..., description="Live model's QLIKE improvement over the benchmark, %")


class BacktestHeadline(BaseModel):
    improvement_pct: float
    years_beating_benchmark: int
    years: int
    median_abs_error_pts: float
    dm_p: float | None = None


"""
Forecast vs realised volatility on one day; values are annualised %, keyed by series name
"""
BacktestPoint = dict[str, str | float]


"""
Walk-forward evidence for the volatility forecasts, exported by the research pipeline
"""
class BacktestResponse(BaseModel):
    generated_at: datetime
    symbol: str
    name: str
    live_model: str
    benchmark: str
    horizon_days: int
    test_start: str
    test_end: str
    forecasts: int
    headline: BacktestHeadline
    models: list[BacktestModel]
    yearly: list[BacktestYear]
    crash: list[BacktestPoint]
    recent: list[BacktestPoint]


"""
One market's walk-forward backtest: the live model against its benchmark on that market's own history.
rows are [date, actual, benchmark, live model], annualised %, in the order given by columns.
"""
class MarketBacktest(BaseModel):
    symbol: str
    name: str
    live_model: str
    benchmark: str
    horizon_days: int
    test_start: str
    test_end: str
    forecasts: int
    headline: BacktestHeadline
    columns: list[str]
    rows: list[list[str | float]]


"""
One row of the all-markets accuracy table
"""
class MarketAccuracy(BaseModel):
    symbol: str
    name: str
    test_start: str
    headline: BacktestHeadline


class MarketAccuracyResponse(BaseModel):
    generated_at: datetime
    live_model: str
    benchmark: str
    min_train_years: int
    markets: list[MarketAccuracy]


"""
File layout of backtest_markets.json, as written by the research pipeline
"""
class MarketBacktestEntry(BaseModel):
    name: str
    test_start: str
    test_end: str
    forecasts: int
    headline: BacktestHeadline
    columns: list[str]
    rows: list[list[str | float]]


class MarketBacktestFile(BaseModel):
    generated_at: datetime
    live_model: str
    benchmark: str
    horizon_days: int
    min_train_years: int
    markets: dict[str, MarketBacktestEntry]
