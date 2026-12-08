"""Small helpers shared by providers. Nothing here knows a provider."""

import re
from collections.abc import Callable
from datetime import datetime

from backend.core.models import Bar


def parse_time(iso: str) -> float:
    """RFC 3339 to epoch seconds. Accepts nanoseconds, which datetime cannot hold."""
    return datetime.fromisoformat(re.sub(r"(\.\d{6})\d+", r"\1", iso)).timestamp()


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
