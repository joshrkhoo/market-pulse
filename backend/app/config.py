from dataclasses import dataclass
from datetime import time
from typing import Literal

AssetKind = Literal["index", "stock", "etf", "future"]

# Dashboard grouping used by the category filter (independent of quote wording)
Category = Literal["index", "sector", "cross_asset", "commodity", "ai", "robotics", "stock"]

"""
Regular cash-session hours in each exchange's local timezone.
Lunch breaks are treated as closed. Public holidays are not modelled.
"""
US_REGULAR = ((time(9, 30), time(16, 0)),)
ASX_REGULAR = ((time(10, 0), time(16, 0)),)
HK_REGULAR = ((time(9, 30), time(12, 0)), (time(13, 0), time(16, 0)))
JP_REGULAR = ((time(9, 0), time(11, 30)), (time(12, 30), time(15, 0)))
LSE_REGULAR = ((time(8, 0), time(16, 30)),)
XETRA_REGULAR = ((time(9, 0), time(17, 30)),)

"""
Futures sessions. An end at or before the start means the session runs overnight
into the trading day (see market_hours), e.g. CME Globex opens Sunday 18:00 New York time.
"""
# CME Globex energy and metals, New York time, with a daily 17:00-18:00 break
GLOBEX = ((time(18, 0), time(17, 0)),)
# CBOT grains, Chicago time: overnight session, then the day session
CBOT_GRAINS = ((time(19, 0), time(7, 45)), (time(8, 30), time(13, 20)))
# ICE US softs, New York time
ICE_COFFEE = ((time(4, 15), time(13, 30)),)
ICE_SUGAR = ((time(3, 30), time(13, 0)),)


"""
A dataclass for a ticker (index or stock).
Includes regular trading sessions used for open/closed status.
kind controls UI wording: indexes use "level", stocks, ETFs and futures use "price".
category controls which dashboard group (filter tab) the ticker belongs to.
"""
@dataclass(frozen=True)
class Instrument:
    symbol: str
    name: str
    region: str
    currency: str
    timezone: str
    sessions: tuple[tuple[time, time], ...]
    kind: AssetKind
    category: Category


# Keep the old name so existing comments/imports that say IndexInstrument still make sense.
IndexInstrument = Instrument


# A US-listed ticker: USD, New York hours
def _us(symbol: str, name: str, kind: AssetKind, category: Category) -> Instrument:
    return Instrument(symbol, name, "United States", "USD", "America/New_York", US_REGULAR, kind, category)


# A Tokyo-listed stock: JPY, Tokyo hours
def _tokyo(symbol: str, name: str, category: Category) -> Instrument:
    return Instrument(symbol, name, "Japan", "JPY", "Asia/Tokyo", JP_REGULAR, "stock", category)


# A US futures contract (Yahoo's continuous front month), quoted in USD
def _future(symbol: str, name: str, timezone: str, sessions: tuple[tuple[time, time], ...]) -> Instrument:
    return Instrument(symbol, name, "United States", "USD", timezone, sessions, "future", "commodity")


"""
Equity indices across regions.
Use a tuple to ensure immutability and order.
"""
INDICES: tuple[Instrument, ...] = (
    Instrument("^GSPC", "S&P 500", "United States", "USD", "America/New_York", US_REGULAR, "index", "index"),
    Instrument("^IXIC", "NASDAQ Composite", "United States", "USD", "America/New_York", US_REGULAR, "index", "index"),
    Instrument("^DJI", "Dow Jones Industrial Average", "United States", "USD", "America/New_York", US_REGULAR, "index", "index"),
    Instrument("^RUT", "Russell 2000", "United States", "USD", "America/New_York", US_REGULAR, "index", "index"),
    Instrument("^FTSE", "FTSE 100", "United Kingdom", "GBP", "Europe/London", LSE_REGULAR, "index", "index"),
    Instrument("^STOXX50E", "Euro Stoxx 50", "Europe", "EUR", "Europe/Berlin", XETRA_REGULAR, "index", "index"),
    Instrument("^AXJO", "ASX 200", "Australia", "AUD", "Australia/Sydney", ASX_REGULAR, "index", "index"),
    Instrument("^HSI", "Hang Seng Index", "Hong Kong", "HKD", "Asia/Hong_Kong", HK_REGULAR, "index", "index"),
    Instrument("^N225", "Nikkei 225", "Japan", "JPY", "Asia/Tokyo", JP_REGULAR, "index", "index"),
)

"""
SPDR sector ETFs: the 11 GICS sectors of the S&P 500.
A compact cross-section for PCA / correlation / regime work.
"""
SECTORS: tuple[Instrument, ...] = (
    _us("XLK", "Technology Select Sector", "etf", "sector"),
    _us("XLF", "Financial Select Sector", "etf", "sector"),
    _us("XLV", "Health Care Select Sector", "etf", "sector"),
    _us("XLY", "Consumer Discretionary Select Sector", "etf", "sector"),
    _us("XLP", "Consumer Staples Select Sector", "etf", "sector"),
    _us("XLE", "Energy Select Sector", "etf", "sector"),
    _us("XLI", "Industrial Select Sector", "etf", "sector"),
    _us("XLB", "Materials Select Sector", "etf", "sector"),
    _us("XLU", "Utilities Select Sector", "etf", "sector"),
    _us("XLRE", "Real Estate Select Sector", "etf", "sector"),
    _us("XLC", "Communication Services Select Sector", "etf", "sector"),
)

"""
Cross-asset proxies (commodities, rates, credit, dollar, volatility) via US-listed ETFs.
ETFs keep regular US hours, unlike near-24h futures, so session status stays accurate.
"""
CROSS_ASSET: tuple[Instrument, ...] = (
    _us("^VIX", "CBOE Volatility Index", "index", "cross_asset"),
    _us("GLD", "Gold (SPDR Gold Shares)", "etf", "cross_asset"),
    _us("SLV", "Silver (iShares Silver Trust)", "etf", "cross_asset"),
    _us("USO", "Crude Oil (United States Oil Fund)", "etf", "cross_asset"),
    _us("TLT", "20+ Year Treasuries (iShares)", "etf", "cross_asset"),
    _us("HYG", "High Yield Corporate Bonds (iShares)", "etf", "cross_asset"),
    _us("UUP", "US Dollar Index Bullish (Invesco)", "etf", "cross_asset"),
)

"""
Commodity futures: energy, metals and agriculture.
Yahoo's =F tickers roll from one contract to the next, so a roll day can show a small jump.
Grains and softs are quoted in US cents, as the exchanges quote them.
"""
COMMODITIES: tuple[Instrument, ...] = (
    _future("CL=F", "WTI Crude Oil ($/barrel)", "America/New_York", GLOBEX),
    _future("BZ=F", "Brent Crude Oil ($/barrel)", "America/New_York", GLOBEX),
    _future("NG=F", "Natural Gas ($/MMBtu)", "America/New_York", GLOBEX),
    _future("RB=F", "Gasoline ($/gallon)", "America/New_York", GLOBEX),
    _future("GC=F", "Gold ($/oz)", "America/New_York", GLOBEX),
    _future("SI=F", "Silver ($/oz)", "America/New_York", GLOBEX),
    _future("HG=F", "Copper ($/lb)", "America/New_York", GLOBEX),
    _future("PL=F", "Platinum ($/oz)", "America/New_York", GLOBEX),
    _future("ZC=F", "Corn (¢/bushel)", "America/Chicago", CBOT_GRAINS),
    _future("ZW=F", "Wheat (¢/bushel)", "America/Chicago", CBOT_GRAINS),
    _future("ZS=F", "Soybeans (¢/bushel)", "America/Chicago", CBOT_GRAINS),
    _future("KC=F", "Coffee (¢/lb)", "America/New_York", ICE_COFFEE),
    _future("SB=F", "Sugar (¢/lb)", "America/New_York", ICE_SUGAR),
)

"""
AI: chip makers, cloud and model builders, and AI infrastructure.
OpenAI and Anthropic are private, so their listed backers stand in for them:
Microsoft and SoftBank (OpenAI), Amazon and Alphabet (Anthropic), NVIDIA (both).
"""
AI: tuple[Instrument, ...] = tuple(
    _us(symbol, name, "stock", "ai")
    for symbol, name in (
        ("NVDA", "NVIDIA"),
        ("MSFT", "Microsoft"),
        ("GOOGL", "Alphabet"),
        ("AMZN", "Amazon"),
        ("META", "Meta Platforms"),
        ("AVGO", "Broadcom"),
        ("AMD", "AMD"),
        ("TSM", "TSMC"),
        ("ASML", "ASML"),
        ("ARM", "Arm Holdings"),
        ("ORCL", "Oracle"),
        ("PLTR", "Palantir"),
        ("CRWV", "CoreWeave"),
    )
) + (_tokyo("9984.T", "SoftBank Group", "ai"),)

"""
Robotics and industrial automation.
"""
ROBOTICS: tuple[Instrument, ...] = (
    _us("ISRG", "Intuitive Surgical", "stock", "robotics"),
    _us("TER", "Teradyne (Universal Robots)", "stock", "robotics"),
    _us("ROK", "Rockwell Automation", "stock", "robotics"),
    _us("SYM", "Symbotic", "stock", "robotics"),
    _tokyo("6954.T", "Fanuc", "robotics"),
    _tokyo("6506.T", "Yaskawa Electric", "robotics"),
    _us("BOTZ", "Robotics & AI ETF (Global X)", "etf", "robotics"),
)

"""
Large-cap US stocks spread across sectors. Quoted as prices, not index levels.
"""
STOCKS: tuple[Instrument, ...] = tuple(
    _us(symbol, name, "stock", "stock")
    for symbol, name in (
        ("AAPL", "Apple"),
        ("TSLA", "Tesla"),
        ("ADBE", "Adobe"),
        ("CRM", "Salesforce"),
        ("NFLX", "Netflix"),
        ("BRK-B", "Berkshire Hathaway"),
        ("JPM", "JPMorgan Chase"),
        ("BAC", "Bank of America"),
        ("V", "Visa"),
        ("MA", "Mastercard"),
        ("LLY", "Eli Lilly"),
        ("UNH", "UnitedHealth"),
        ("JNJ", "Johnson & Johnson"),
        ("MRK", "Merck"),
        ("ABBV", "AbbVie"),
        ("WMT", "Walmart"),
        ("COST", "Costco"),
        ("HD", "Home Depot"),
        ("PG", "Procter & Gamble"),
        ("KO", "Coca-Cola"),
        ("PEP", "PepsiCo"),
        ("XOM", "Exxon Mobil"),
        ("CVX", "Chevron"),
    )
)

# All tickers shown on the dashboard, in display order
INSTRUMENTS: tuple[Instrument, ...] = INDICES + SECTORS + CROSS_ASSET + COMMODITIES + AI + ROBOTICS + STOCKS

# A dictionary of instruments by Yahoo Finance symbol
INSTRUMENT_BY_SYMBOL: dict[str, Instrument] = {i.symbol: i for i in INSTRUMENTS}
INDEX_BY_SYMBOL = INSTRUMENT_BY_SYMBOL

# User-facing chart ranges mapped to yfinance period/interval pairs.
PERIOD_CONFIG: dict[str, dict[str, str]] = {
    "1D": {"period": "1d", "interval": "5m"},
    "1W": {"period": "5d", "interval": "1h"},
    "1M": {"period": "1mo", "interval": "1d"},
    "3M": {"period": "3mo", "interval": "1d"},
    "6M": {"period": "6mo", "interval": "1d"},
    "YTD": {"period": "ytd", "interval": "1d"},
    "1Y": {"period": "1y", "interval": "1d"},
    "5Y": {"period": "5y", "interval": "1d"},
    "MAX": {"period": "max", "interval": "1d"},
}

# Ranges built from intraday bars: their timestamps keep the time of day
INTRADAY_PERIODS: tuple[str, ...] = ("1D", "1W")

# FX for intraday comparisons is fetched over a wider window, so markets that traded
# before the FX window starts (e.g. Tokyo's morning) still have a rate to convert with
FX_INTRADAY_CONFIG: dict[str, dict[str, str]] = {
    "1D": {"period": "5d", "interval": "5m"},
    "1W": {"period": "1mo", "interval": "1h"},
}

DEFAULT_PERIOD = "1M"
SNAPSHOT_LOOKBACK_DAYS = "10d"
# Snapshot cache is short so last quotes can refresh while markets are open
SNAPSHOT_CACHE_SECONDS = 15
# Parallel Yahoo requests when snapshotting the whole universe
SNAPSHOT_FETCH_WORKERS = 24
HISTORY_CACHE_SECONDS = 60

# Comparison chart: base-currency performance after FX conversion + rebase to 100
DEFAULT_BASE_CURRENCY = "USD"
BASE_CURRENCIES: tuple[str, ...] = ("USD", "AUD", "EUR", "GBP", "JPY", "HKD")
# Every chart range can be compared; 1D and 1W align FX on intraday timestamps
COMPARISON_PERIODS: tuple[str, ...] = tuple(PERIOD_CONFIG)
COMPARISON_CACHE_SECONDS = 120
# Return perspectives the compare endpoint accepts (see models.Perspective)
COMPARISON_PERSPECTIVES: tuple[str, ...] = ("local", "base")
# Cap the compare set so the multi-line chart stays readable
MAX_COMPARISON_SYMBOLS = 6
