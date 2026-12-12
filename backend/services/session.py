"""Regular trading hours for stocks: 09:30 to 16:00 New York time.

With extended hours hidden, intraday stock bars hold only trades in regular hours, and
each day's bars start at the open: 1h bars at 09:30, 10:30 ... 15:30 (a half hour),
4h bars at 09:30 and 13:30 (two and a half hours). They are built here from base bars
that divide half an hour, never taken from the provider's hourly bars, which start on
the hour and so mix in pre-market trades. Daily and longer bars and other asset
classes are left as the provider sends them. Holidays and early closes are not known:
a day simply has fewer bars.
"""

from datetime import UTC, datetime, time
from functools import lru_cache
from math import gcd
from zoneinfo import ZoneInfo

from backend.core.models import Instrument, Timeframe
from backend.core.provider import DataProvider

NEW_YORK = ZoneInfo("America/New_York")
OPEN = time(9, 30)
CLOSE = time(16, 0)  # the bar countdown has its own copy: frontend/src/chart/countdown.ts
HALF_HOUR = 1800


def applies(instrument: Instrument, timeframe: Timeframe) -> bool:
    """Whether hiding extended hours changes these bars: intraday bars on an exchange."""
    return instrument.session == "exchange" and timeframe.fixed and timeframe.seconds < 86400


@lru_cache(maxsize=4096)
def _hours(date: int) -> tuple[int, int]:
    """Open and close, UTC seconds, of the New York trading day on this UTC date (its 00:00)."""
    day = datetime.fromtimestamp(date, UTC).date()
    open_ = datetime.combine(day, OPEN, NEW_YORK)
    close = datetime.combine(day, CLOSE, NEW_YORK)
    return int(open_.timestamp()), int(close.timestamp())


def hours(t: int) -> tuple[int, int]:
    """Open and close of the trading day `t` falls on. Regular hours are 13:30 to 21:00 UTC
    at the latest, so the UTC date is the New York date."""
    return _hours(t - t % 86400)


def regular(t: int) -> bool:
    open_, close = hours(t)
    return open_ <= t < close


def bucket(t: int, timeframe: Timeframe) -> int:
    """Open time of the regular-hours `timeframe` bar that holds `t` (counted from the open)."""
    open_, _ = hours(t)
    return open_ + (t - open_) // timeframe.seconds * timeframe.seconds


def bucket_end(start: int, timeframe: Timeframe) -> int:
    """When the regular-hours bar that opens at `start` closes: a whole bar, or the close."""
    return min(start + timeframe.seconds, hours(start)[1])


def base(provider: DataProvider, timeframe: Timeframe) -> Timeframe:
    """The coarsest native timeframe that divides both `timeframe` and half an hour."""
    whole = gcd(timeframe.seconds, HALF_HOUR)
    fits = [tf for tf in provider.native_timeframes if tf.fixed and whole % tf.seconds == 0]
    if not fits:
        raise ValueError(f"{provider.name} cannot build regular-hours {timeframe.value} bars.")
    return max(fits, key=lambda tf: tf.seconds)
