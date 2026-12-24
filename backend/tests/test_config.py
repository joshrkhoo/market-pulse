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


def test_new_groups_present():
    categories = {i.category for i in INSTRUMENTS}
    assert {"commodity", "ai", "robotics"} <= categories
    assert INSTRUMENT_BY_SYMBOL["CL=F"].kind == "future"
    assert INSTRUMENT_BY_SYMBOL["NVDA"].category == "ai"
    assert INSTRUMENT_BY_SYMBOL["6954.T"].currency == "JPY"


def test_futures_open_sunday_evening():
    now = datetime(2026, 9, 6, 19, 0, tzinfo=ZoneInfo("America/New_York"))
    is_open, note = get_session(INSTRUMENT_BY_SYMBOL["CL=F"], now)
    assert is_open is True
    assert note == "Closes 17:00"


def test_futures_daily_break_and_weekend():
    gold = INSTRUMENT_BY_SYMBOL["GC=F"]
    tz = ZoneInfo("America/New_York")
    # Wednesday 17:30: the daily maintenance break
    assert get_session(gold, datetime(2026, 9, 2, 17, 30, tzinfo=tz)) == (False, "Opens 18:00")
    # Friday 18:30: no Friday-night session, next open is Sunday evening
    assert get_session(gold, datetime(2026, 9, 4, 18, 30, tzinfo=tz)) == (False, "Opens Sun 18:00")
    # Saturday
    assert get_session(gold, datetime(2026, 9, 5, 12, 0, tzinfo=tz))[0] is False


def test_grains_overnight_and_day_sessions():
    corn = INSTRUMENT_BY_SYMBOL["ZC=F"]
    tz = ZoneInfo("America/Chicago")
    assert get_session(corn, datetime(2026, 9, 2, 22, 0, tzinfo=tz)) == (True, "Closes 07:45")
    assert get_session(corn, datetime(2026, 9, 3, 8, 0, tzinfo=tz)) == (False, "Opens 08:30")
    assert get_session(corn, datetime(2026, 9, 3, 15, 0, tzinfo=tz)) == (False, "Opens 19:00")
