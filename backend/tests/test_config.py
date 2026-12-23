from datetime import datetime
from zoneinfo import ZoneInfo

from backend.app.config import INSTRUMENT_BY_SYMBOL, INSTRUMENTS, SECTORS
from backend.app.services.market_hours import get_session


def test_symbols_are_unique():
    symbols = [i.symbol for i in INSTRUMENTS]
    assert len(symbols) == len(set(symbols))


def test_all_eleven_sectors_present():
    assert len(SECTORS) == 11
    assert all(i.kind == "etf" and i.category == "sector" for i in SECTORS)


def test_vix_is_quoted_as_level():
    vix = INSTRUMENT_BY_SYMBOL["^VIX"]
    assert vix.kind == "index"
    assert vix.category == "cross_asset"


def test_ftse_open_in_london_morning():
    now = datetime(2026, 9, 3, 9, 0, tzinfo=ZoneInfo("Europe/London"))
    is_open, note = get_session(INSTRUMENT_BY_SYMBOL["^FTSE"], now)
    assert is_open is True
    assert note == "Closes 16:30"


def test_stoxx_closed_after_xetra_close():
    now = datetime(2026, 9, 3, 18, 0, tzinfo=ZoneInfo("Europe/Berlin"))
    is_open, _ = get_session(INSTRUMENT_BY_SYMBOL["^STOXX50E"], now)
    assert is_open is False
