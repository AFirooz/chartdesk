"""Small helpers shared by providers. Nothing here knows a provider."""

import asyncio
import re
from collections.abc import Awaitable, Callable, Iterable
from dataclasses import dataclass
from datetime import UTC, date, datetime
from typing import Any, NoReturn

import httpx

from backend.core.models import Bar, Instrument, Timeframe
from backend.core.provider import ProviderError, ProviderRateLimited, ProviderUnavailable

ATTEMPTS = 3


def parse_time(iso: str) -> float:
    """RFC 3339 to epoch seconds. Accepts nanoseconds, which datetime cannot hold."""
    return datetime.fromisoformat(re.sub(r"(\.\d{6})\d+", r"\1", iso)).timestamp()


def iso_time(t: int) -> str:
    return datetime.fromtimestamp(t, UTC).strftime("%Y-%m-%dT%H:%M:%SZ")


# --- time -------------------------------------------------------------------


@dataclass(frozen=True)
class DayScale:
    """A provider's daily bars: shown at 00:00 UTC of a date, while the day really opens
    at another instant (New York midnight for stocks, 17:00 New York for FX). Every
    other timeframe keeps real times."""

    label: Callable[[float], int]  # 00:00 UTC of the day that holds an instant
    opens: Callable[[date], float]  # the instant the day shown on a date opens

    def bucket(self, t: float, timeframe: Timeframe) -> int:
        """Open time, as shown, of the bar that holds instant `t`."""
        if timeframe is Timeframe.D1:
            return self.label(t)
        return int(t) - int(t) % timeframe.seconds

    def real(self, x: int, timeframe: Timeframe) -> int:
        """A time on the shown scale as a real instant."""
        if timeframe is not Timeframe.D1:
            return x
        day = x - x % 86_400
        return int(self.opens(datetime.fromtimestamp(day, UTC).date())) + x - day


# --- search -----------------------------------------------------------------


def search_pairs(
    instruments: Iterable[Instrument],
    query: str,
    order: Callable[[Instrument], tuple] = lambda inst: (inst.symbol,),
) -> list[Instrument]:
    """BASE/QUOTE instruments that match typed text, best first: the pair itself, its
    base currency, a base that starts with the text, then the text anywhere in the pair
    or its name. Within each, pairs quoted in USD come first, then `order`. Separators
    do not matter: "eur/usd", "EUR_USD" and "eurusd" are the same."""
    q = query.strip().upper()
    compact = re.sub(r"[/_\- ]", "", q)
    if not compact:
        return []

    def rank(inst: Instrument) -> tuple | None:
        base, quote = inst.symbol.split("/")
        if inst.symbol == q or base + quote == compact:
            tier = 0
        elif base == compact:
            tier = 1
        elif base.startswith(compact):
            tier = 2
        elif compact in base + quote or q in inst.name.upper():
            tier = 3
        else:
            return None
        return (tier, quote != "USD", *order(inst))

    ranked = [(r, inst) for inst in instruments if (r := rank(inst))]
    return [inst for _, inst in sorted(ranked, key=lambda pair: pair[0])]


# --- HTTP -------------------------------------------------------------------


class Retry(Exception):
    """A failure worth another attempt; carries the error to raise if attempts run out."""

    def __init__(self, error: ProviderError):
        super().__init__()
        self.error = error


class Pacer:
    """Spaces requests at least `min_interval` seconds apart."""

    def __init__(self, min_interval: float):
        self._min_interval = min_interval
        self._lock = asyncio.Lock()
        self._next_slot = 0.0

    async def wait(self) -> None:
        async with self._lock:
            loop = asyncio.get_running_loop()
            wait = self._next_slot - loop.time()
            if wait > 0:
                await asyncio.sleep(wait)
            self._next_slot = loop.time() + self._min_interval


def raise_if_retryable(name: str, status: int) -> None:
    """Raise Retry for an answer that may differ next time: rate limited, or a server error."""
    if status == 429:
        raise Retry(ProviderRateLimited(f"{name} rate limit reached. Try again shortly."))
    if status >= 500:
        raise Retry(ProviderUnavailable(f"{name} returned HTTP {status}."))


def error_text(response: httpx.Response, key: str) -> str:
    """The message in a JSON error body, or "" when there is none."""
    try:
        return str(response.json().get(key, ""))
    except (ValueError, AttributeError):
        return ""


async def get_json(
    client: httpx.AsyncClient,
    url: str,
    params: dict | None,
    *,
    name: str,
    throttle: Callable[[], Awaitable[None]],
    retry_delay: float,
    fail: Callable[[httpx.Response], NoReturn],
) -> Any:
    """GET a JSON body, with up to ATTEMPTS tries. `name` is the provider's, for messages;
    `throttle` is awaited before each try. `fail` raises the error for an answer that is
    not 200: Retry for one worth another try."""
    error: Exception = ProviderUnavailable(f"{name} request failed.")
    for attempt in range(ATTEMPTS):
        if attempt:
            await asyncio.sleep(retry_delay * 2 ** (attempt - 1))
        await throttle()
        try:
            response = await client.get(url, params=params)
        except httpx.HTTPError as exc:
            error = ProviderUnavailable(f"{name} is unreachable: {type(exc).__name__}.")
            continue
        if response.status_code == 200:
            return response.json()
        try:
            fail(response)
        except Retry as retry:
            error = retry.error
    raise error


# --- live bars --------------------------------------------------------------


class BarBuilder:
    """The current bar, moved by trades. A trade in a later bucket starts a new bar.

    `bucket` maps a trade time to its bar's open time; by default fixed `step`-second bars.
    """

    def __init__(
        self,
        step: int,
        bar: Bar | None = None,
        bucket: Callable[[float], int] | None = None,
    ):
        self.bucket = bucket or (lambda t: int(t) - int(t) % step)
        self.bar = bar

    def trade(self, t: float, price: float, size: float) -> Bar | None:
        """Apply one trade; returns the changed bar, or None for a trade from an older bar."""
        start = self.bucket(t)
        bar = self.bar
        if bar is None or start > bar.time:
            self.bar = Bar(time=start, open=price, high=price, low=price, close=price, volume=size)
        elif start == bar.time:
            self.bar = bar.model_copy(
                update={
                    "high": max(bar.high, price),
                    "low": min(bar.low, price),
                    "close": price,
                    "volume": bar.volume + size,
                }
            )
        else:
            return None
        return self.bar
