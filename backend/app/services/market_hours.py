from datetime import date, datetime, time, timedelta, timezone
from zoneinfo import ZoneInfo

from backend.app.config import Instrument

WEEKDAYS = ("Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun")


"""
Concrete open/close datetimes for one trading day (a weekday).
A session whose end is at or before its start runs overnight: it opens the evening
before the trading day and closes on it (e.g. futures open Sunday 18:00 for Monday).
"""
def _trading_day_intervals(
    day: date, sessions: tuple[tuple[time, time], ...], tz: ZoneInfo
) -> list[tuple[datetime, datetime]]:
    intervals = []
    for start, end in sessions:
        start_day = day - timedelta(days=1) if end <= start else day
        intervals.append((datetime.combine(start_day, start, tzinfo=tz), datetime.combine(day, end, tzinfo=tz)))
    return intervals


"""
Every session interval for trading days from yesterday to a week ahead, in time order
"""
def _upcoming_intervals(local_now: datetime, sessions: tuple[tuple[time, time], ...]) -> list[tuple[datetime, datetime]]:
    intervals = []
    for day_offset in range(-1, 9):
        day = (local_now + timedelta(days=day_offset)).date()
        if day.weekday() < 5:
            intervals.extend(_trading_day_intervals(day, sessions, local_now.tzinfo))
    return sorted(intervals)


"""
Return (is_open, short note) using weekday + regular hours only.
The note is either "Closes HH:MM" or "Opens HH:MM" / "Opens Mon HH:MM".
"""
def get_session(instrument: Instrument, now: datetime | None = None) -> tuple[bool, str]:
    now_utc = now or datetime.now(timezone.utc)
    if now_utc.tzinfo is None:
        now_utc = now_utc.replace(tzinfo=timezone.utc)
    local = now_utc.astimezone(ZoneInfo(instrument.timezone))
    intervals = _upcoming_intervals(local, instrument.sessions)

    # End time is exclusive
    for start, end in intervals:
        if start <= local < end:
            return True, f"Closes {end.strftime('%H:%M')}"

    upcoming = [start for start, _end in intervals if start > local]
    nxt = upcoming[0] if upcoming else local + timedelta(days=1)
    if nxt.date() == local.date():
        return False, f"Opens {nxt.strftime('%H:%M')}"
    return False, f"Opens {WEEKDAYS[nxt.weekday()]} {nxt.strftime('%H:%M')}"
