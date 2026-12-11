"""OANDA v20 market data for FX pairs. Read-only: every request is a GET.

Docs (read 2026-12-10):
- guide: https://developer.oanda.com/rest-live-v20/development-guide/
- candles and the pricing stream: https://developer.oanda.com/rest-live-v20/pricing-ep/
- candle fields: https://developer.oanda.com/rest-live-v20/instrument-df/
- accounts and instruments: https://developer.oanda.com/rest-live-v20/account-ep/

Bars are OANDA's mid candles. Volume is OANDA's count of price changes ("tick volume").
Daily candles open at 17:00 New York, the FX day; each is shown on the date of the trading
day it opens (Sunday 17:00 New York opens Monday), at 00:00 UTC like every daily bar here.

The instrument list and the price stream sit under an account ID, which is read from
GET /v3/accounts (or OANDA_ACCOUNT_ID). Nothing else about the account is read, and
nothing is ever sent to it.

Live bars: mid prices from the pricing stream move the current bar, and every
RESYNC_SECONDS the bar is replaced by OANDA's own candle, so its volume and range match
what a reload shows. The stream sends at most four prices a second, so between resyncs
the volume runs behind.
"""

import asyncio
import calendar
import json
import os
import time
from collections.abc import AsyncIterator, Callable
from datetime import UTC, datetime, timedelta
from typing import Any
from zoneinfo import ZoneInfo

import httpx

from backend.core.models import AssetClass, Bar, Instrument, Timeframe
from backend.core.provider import (
    ProviderAuthError,
    ProviderNotConfigured,
    ProviderRateLimited,
    ProviderUnavailable,
    UnknownSymbol,
)
from backend.providers.common import BarBuilder

HOSTS = {
    "practice": ("https://api-fxpractice.oanda.com", "https://stream-fxpractice.oanda.com"),
    "live": ("https://api-fxtrade.oanda.com", "https://stream-fxtrade.oanda.com"),
}
# Candles per request. The documented maximum is 5,000; a range given by `from` and `to`
# may include a candle at each end, so stay well under it.
PAGE_SIZE = 4000
FUTURE_MARGIN = 60  # seconds; a `to` closer to now than this is sent as a count instead
REQUESTS_PER_SECOND = 50  # documented limit: 120 a second; recommended 100
ATTEMPTS = 3
INSTRUMENTS_TTL = 86_400
RECONNECTS = 4  # stream connections in a row that fail before the stream gives up
RESYNC_SECONDS = 10.0
STREAM_READ_TIMEOUT = 30.0  # heartbeats come every 5 seconds
NY = ZoneInfo("America/New_York")
DAY_OPEN_HOUR = 17  # New York; OANDA's default dailyAlignment
GRANULARITIES = {
    Timeframe.M1: "M1",
    Timeframe.M5: "M5",
    Timeframe.M15: "M15",
    Timeframe.H1: "H1",
    Timeframe.D1: "D",
}
AUTH_MESSAGE = "OANDA rejected the token. Check OANDA_API_TOKEN and OANDA_ENV in .env."
CURRENCIES = {
    "AUD": "Australian Dollar",
    "CAD": "Canadian Dollar",
    "CHF": "Swiss Franc",
    "CNH": "Chinese Yuan (offshore)",
    "CZK": "Czech Koruna",
    "DKK": "Danish Krone",
    "EUR": "Euro",
    "GBP": "British Pound",
    "HKD": "Hong Kong Dollar",
    "HUF": "Hungarian Forint",
    "JPY": "Japanese Yen",
    "MXN": "Mexican Peso",
    "NOK": "Norwegian Krone",
    "NZD": "New Zealand Dollar",
    "PLN": "Polish Zloty",
    "SEK": "Swedish Krona",
    "SGD": "Singapore Dollar",
    "THB": "Thai Baht",
    "TRY": "Turkish Lira",
    "USD": "US Dollar",
    "ZAR": "South African Rand",
}


# --- time -------------------------------------------------------------------


def day_label(t: float) -> int:
    """00:00 UTC of the trading day that instant `t` belongs to. The FX day runs from
    17:00 New York to 17:00 the next day and takes the later date."""
    ny = datetime.fromtimestamp(t, NY)
    date = ny.date() + timedelta(days=1) if ny.hour >= DAY_OPEN_HOUR else ny.date()
    return calendar.timegm(date.timetuple())


def _real(x: int, timeframe: Timeframe) -> int:
    """A time on this provider's daily-bar scale as a real instant: the label of day D
    is 17:00 New York on D - 1."""
    if timeframe is not Timeframe.D1:
        return x
    day = x - x % 86_400
    date = datetime.fromtimestamp(day, UTC).date() - timedelta(days=1)
    opens = datetime(date.year, date.month, date.day, DAY_OPEN_HOUR, tzinfo=NY).timestamp()
    return int(opens) + x - day


def _bucket(t: float, timeframe: Timeframe) -> int:
    if timeframe is Timeframe.D1:
        return day_label(t)
    return int(t) - int(t) % timeframe.seconds


def _label(t: int, timeframe: Timeframe) -> int:
    """A candle's open time as shown: daily candles move to their trading day."""
    return day_label(t) if timeframe is Timeframe.D1 else t


def _name(base: str, quote: str) -> str:
    return f"{CURRENCIES.get(base, base)} / {CURRENCIES.get(quote, quote)}"


class OandaProvider:
    name = "OANDA"
    asset_classes = frozenset({AssetClass.FX})
    # The service builds 4h from 1h (bars on UTC 4-hour boundaries), and W and M from 1d.
    native_timeframes = frozenset(GRANULARITIES)

    def __init__(
        self,
        token: str,
        environment: str = "practice",
        account_id: str | None = None,
        client: httpx.AsyncClient | None = None,
        stream_client: httpx.AsyncClient | None = None,
        clock: Callable[[], float] = time.time,
        requests_per_second: int = REQUESTS_PER_SECOND,
        retry_delay: float = 0.5,
        resync_seconds: float = RESYNC_SECONDS,
    ):
        api, stream = HOSTS[environment]
        # The token travels only in this header.
        headers = {"Authorization": f"Bearer {token}", "Accept-Datetime-Format": "UNIX"}
        self._client = client or httpx.AsyncClient(base_url=api, timeout=20)
        self._client.headers.update(headers)
        self._stream_client = stream_client or httpx.AsyncClient(
            base_url=stream, timeout=httpx.Timeout(20, read=STREAM_READ_TIMEOUT)
        )
        self._stream_client.headers.update(headers)
        self._account_id = account_id
        self._account_lock = asyncio.Lock()
        self._clock = clock
        self._min_interval = 1 / requests_per_second
        self._retry_delay = retry_delay
        self._resync = resync_seconds
        self._throttle_lock = asyncio.Lock()
        self._next_slot = 0.0
        self._instruments: dict[str, tuple[Instrument, str]] = {}  # symbol -> (it, OANDA name)
        self._instruments_at = 0.0

    @classmethod
    def from_env(cls) -> "OandaProvider":
        token = os.environ.get("OANDA_API_TOKEN", "").strip()
        if not token:
            raise ProviderNotConfigured("Set OANDA_API_TOKEN in .env.")
        environment = os.environ.get("OANDA_ENV", "").strip().lower() or "practice"
        if environment not in HOSTS:
            raise ProviderNotConfigured('OANDA_ENV in .env must be "practice" or "live".')
        account_id = os.environ.get("OANDA_ACCOUNT_ID", "").strip() or None
        return cls(token, environment, account_id)

    # --- protocol ----------------------------------------------------------

    async def search(self, query: str, asset_class: AssetClass) -> list[Instrument]:
        if asset_class not in self.asset_classes:
            return []
        q = query.strip().upper()
        compact = q.replace("/", "").replace("_", "").replace("-", "").replace(" ", "")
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
            return (tier, quote != "USD", inst.symbol)

        instruments = await self._load_instruments()
        ranked = [(r, it) for it, _ in instruments.values() if (r := rank(it))]
        return [it for _, it in sorted(ranked, key=lambda pair: pair[0])]

    async def get_bars(
        self, instrument: Instrument, timeframe: Timeframe, start: int, end: int
    ) -> list[Bar]:
        now = int(self._clock())
        end = min(end, _bucket(now, timeframe) + timeframe.seconds)  # nothing past "now"
        if start >= end:
            return []
        native = await self._native(instrument.symbol)
        lo, hi = _real(start, timeframe), _real(end, timeframe)
        span = PAGE_SIZE * timeframe.seconds
        windows = [(a, min(a + span, hi)) for a in range(lo, hi, span)]
        pages = await asyncio.gather(*(self._candles(native, timeframe, a, b) for a, b in windows))
        by_time: dict[int, Bar] = {}
        for page in pages:
            for candle in page:
                when = _label(int(float(candle["time"])), timeframe)
                if start <= when < end and "mid" in candle:
                    mid = candle["mid"]
                    by_time[when] = Bar(
                        time=when,
                        open=float(mid["o"]),
                        high=float(mid["h"]),
                        low=float(mid["l"]),
                        close=float(mid["c"]),
                        volume=float(candle.get("volume", 0)),
                    )
        return [by_time[t] for t in sorted(by_time)]

    async def stream_bars(self, instrument: Instrument, timeframe: Timeframe) -> AsyncIterator[Bar]:
        native = await self._native(instrument.symbol)
        account = await self._account()
        path = f"/v3/accounts/{account}/pricing/stream"
        failures = 0
        while True:
            try:
                async with self._stream_client.stream(
                    "GET", path, params={"instruments": native, "snapshot": "true"}
                ) as response:
                    if response.status_code != 200:
                        await response.aread()
                        self._raise_for(response, instrument.symbol)
                    builder = await self._current(instrument, timeframe)
                    synced = self._clock()
                    if builder.bar:
                        yield builder.bar
                    async for line in response.aiter_lines():
                        if not line.strip():
                            continue
                        message = json.loads(line)
                        if self._clock() - synced >= self._resync:
                            synced = self._clock()
                            bar = await self._resynced(builder, instrument, timeframe)
                            if bar:
                                yield bar
                        if message.get("type") != "PRICE" or message.get("instrument") != native:
                            continue  # heartbeats keep the connection alive
                        mid = _mid(message)
                        if mid is None:
                            continue
                        failures = 0
                        bar = builder.trade(float(message["time"]), mid, 1)
                        if bar:
                            yield bar
            except (httpx.TransportError, _Retry):
                pass  # dropped, timed out or refused; reconnect below
            failures += 1
            if failures >= RECONNECTS:
                raise ProviderUnavailable("OANDA price stream is unreachable.")
            await asyncio.sleep(self._retry_delay * 2 ** (failures - 1))

    # --- live helpers ------------------------------------------------------

    async def _current(self, instrument: Instrument, timeframe: Timeframe) -> BarBuilder:
        start = _bucket(self._clock(), timeframe)
        bars = await self.get_bars(instrument, timeframe, start, start + timeframe.seconds)
        return BarBuilder(
            timeframe.seconds, bars[-1] if bars else None, bucket=lambda t: _bucket(t, timeframe)
        )

    async def _resynced(
        self, builder: BarBuilder, instrument: Instrument, timeframe: Timeframe
    ) -> Bar | None:
        """Replace the current bar with OANDA's candle, keeping a newer streamed close."""
        fresh = (await self._current(instrument, timeframe)).bar
        if fresh is None:
            return None
        built = builder.bar
        if built is not None and built.time > fresh.time:
            return None  # the candle for the new bar is not out yet
        if built is not None and built.time == fresh.time:
            fresh = fresh.model_copy(
                update={
                    "high": max(fresh.high, built.high),
                    "low": min(fresh.low, built.low),
                    "close": built.close,
                }
            )
        builder.bar = fresh
        return fresh

    # --- account and instruments -------------------------------------------

    async def _account(self) -> str:
        async with self._account_lock:
            if self._account_id is None:
                accounts = (await self._get("/v3/accounts")).get("accounts") or []
                if not accounts:
                    raise ProviderAuthError("The OANDA token has no account to read prices with.")
                self._account_id = str(accounts[0]["id"])
            return self._account_id

    async def _native(self, symbol: str) -> str:
        found = (await self._load_instruments()).get(symbol)
        if found is None:
            raise UnknownSymbol(f"OANDA has no FX pair {symbol}.")
        return found[1]

    async def _load_instruments(self) -> dict[str, tuple[Instrument, str]]:
        if self._instruments and time.monotonic() - self._instruments_at < INSTRUMENTS_TTL:
            return self._instruments
        account = await self._account()
        listed = (await self._get(f"/v3/accounts/{account}/instruments")).get("instruments") or []
        instruments: dict[str, tuple[Instrument, str]] = {}
        for raw in listed:
            native = raw.get("name", "")
            if raw.get("type") != "CURRENCY" or native.count("_") != 1:
                continue  # metals and CFDs are not FX
            base, quote = native.split("_")
            symbol = f"{base}/{quote}"
            instruments[symbol] = (
                Instrument(
                    symbol=symbol,
                    asset_class=AssetClass.FX,
                    name=_name(base, quote),
                    price_precision=int(raw.get("displayPrecision", 5)),
                    volume_kind="tick",
                    session="24x5",
                ),
                native,
            )
        self._instruments = instruments
        self._instruments_at = time.monotonic()
        return instruments

    # --- HTTP --------------------------------------------------------------

    async def _candles(self, native: str, timeframe: Timeframe, start: int, end: int) -> list[dict]:
        params = {
            "price": "M",
            "granularity": GRANULARITIES[timeframe],
            "from": str(start),
        }
        if end < self._clock() - FUTURE_MARGIN:
            params["to"] = str(end)
        else:
            # OANDA refuses a `to` in the future (checked live, 2026-12-10: "Invalid value
            # specified for 'to'. Time is in the future"), so the newest window asks for
            # a count from `from` instead; get_bars drops anything past `end`.
            params["count"] = str(PAGE_SIZE + 1)
        if timeframe is Timeframe.D1:
            params |= {
                "dailyAlignment": str(DAY_OPEN_HOUR),
                "alignmentTimezone": "America/New_York",
            }
        page = await self._get(f"/v3/instruments/{native}/candles", params, symbol=native)
        return page.get("candles") or []

    async def _throttle(self) -> None:
        async with self._throttle_lock:
            loop = asyncio.get_running_loop()
            wait = self._next_slot - loop.time()
            if wait > 0:
                await asyncio.sleep(wait)
            self._next_slot = loop.time() + self._min_interval

    async def _get(self, path: str, params: dict | None = None, symbol: str = "") -> Any:
        error: Exception = ProviderUnavailable("OANDA request failed.")
        for attempt in range(ATTEMPTS):
            if attempt:
                await asyncio.sleep(self._retry_delay * 2 ** (attempt - 1))
            await self._throttle()
            try:
                response = await self._client.get(path, params=params)
            except httpx.HTTPError as exc:
                error = ProviderUnavailable(f"OANDA is unreachable: {type(exc).__name__}.")
                continue
            if response.status_code == 200:
                return response.json()
            try:
                self._raise_for(response, symbol)
            except _Retry as retry:
                error = retry.error
        raise error

    @staticmethod
    def _raise_for(response: httpx.Response, symbol: str) -> None:
        """Raise the error for a failed response; _Retry for one worth trying again."""
        status = response.status_code
        message = _message(response)
        if status in (401, 403):
            raise ProviderAuthError(AUTH_MESSAGE)
        if status == 404 or (status == 400 and "instrument" in message.lower()):
            raise UnknownSymbol(f"OANDA has no FX pair {symbol}.")
        if status == 429:
            raise _Retry(ProviderRateLimited("OANDA rate limit reached. Try again shortly."))
        if status >= 500:
            raise _Retry(ProviderUnavailable(f"OANDA returned HTTP {status}."))
        raise ProviderUnavailable(f"OANDA refused the request (HTTP {status}): {message}")


def _mid(price: dict) -> float | None:
    """The middle of the best bid and ask; one side when only one is quoted."""
    sides = [float(side[0]["price"]) for side in (price.get("bids"), price.get("asks")) if side]
    # Rounded only to drop float noise (1.0771600000000001); a half pip stays.
    return round(sum(sides) / len(sides), 10) if sides else None


def _message(response: httpx.Response) -> str:
    try:
        return str(response.json().get("errorMessage", ""))
    except (ValueError, AttributeError):
        return ""


class _Retry(Exception):
    """A failure worth retrying; carries the error to raise if retries run out."""

    def __init__(self, error: Exception | None = None):
        super().__init__()
        self.error = error or ProviderUnavailable("OANDA request failed.")
