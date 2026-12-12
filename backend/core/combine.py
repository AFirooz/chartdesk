"""Folding fine bars into coarser ones. Prices and volumes are only ever combined, never
changed: the first open, the highest high, the lowest low, the last close, the summed
volume."""

from collections.abc import Callable, Iterable

from backend.core.models import Bar


def combine(bars: Iterable[Bar], bucket: Callable[[int], int]) -> list[Bar]:
    """Ascending fine bars into coarser ones. `bucket` gives a coarse bar's open time from
    a fine bar's. A partial bucket yields a partial bar. The input is not changed."""
    out: list[Bar] = []
    for bar in bars:
        start = bucket(bar.time)
        if out and out[-1].time == start:
            last = out[-1]
            last.high = max(last.high, bar.high)
            last.low = min(last.low, bar.low)
            last.close = bar.close
            last.volume += bar.volume
        else:
            out.append(bar.model_copy(update={"time": start}))
    return out
