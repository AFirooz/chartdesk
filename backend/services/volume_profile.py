"""Fixed range volume profile: volume by price over a time range.

`volume_profile` is the math, a pure function over bars. `profile_for_range` picks
which bars to feed it: the finest timeframe that covers the range in at most 5,000 bars.
"""

from backend.core.models import AssetClass, Bar, Timeframe
from backend.services.bars import BarsService, Series

CANDIDATES = [Timeframe.M1, Timeframe.M5, Timeframe.M15, Timeframe.H1, Timeframe.D1]
MAX_BARS = 5000
LATE_BARS = 3  # a first bar this many bars after the start still counts as reaching it


def volume_profile(bars: list[Bar], rows: int = 24, value_area: float = 0.70) -> dict:
    """Spread each bar's volume evenly over its low-high span into `rows` price rows.

    Rows are ordered by price, lowest first. A bar counts as "up" volume when
    close >= open, otherwise "down"; no source gives per-trade direction cheaply.
    """
    if not bars:
        return {
            "price_low": 0.0, "price_high": 0.0, "row_height": 0.0, "rows": [],
            "poc_row": None, "vah": 0.0, "val": 0.0, "total_volume": 0.0,
        }  # fmt: skip
    lo = min(bar.low for bar in bars)
    hi = max(bar.high for bar in bars)
    height = (hi - lo) / rows
    up = [0.0] * rows
    down = [0.0] * rows

    def row_of(price: float) -> int:
        return min(rows - 1, int((price - lo) / height)) if height > 0 else 0

    for bar in bars:
        side = up if bar.close >= bar.open else down
        span = bar.high - bar.low
        if span <= 0 or height <= 0:
            side[row_of(bar.low)] += bar.volume
            continue
        for row in range(row_of(bar.low), row_of(bar.high) + 1):
            bottom = lo + row * height
            overlap = min(bar.high, bottom + height) - max(bar.low, bottom)
            if overlap > 0:
                side[row] += bar.volume * overlap / span

    totals = [u + d for u, d in zip(up, down, strict=True)]
    total = sum(totals)
    middle = (rows - 1) / 2
    # Most volume; on a tie the row nearest the middle of the range, then the lower one.
    poc = max(range(rows), key=lambda r: (totals[r], -abs(r - middle), -r))

    # Value area: grow from the POC, each step taking the larger neighbour (both on a tie).
    low_row = high_row = poc
    included = totals[poc]
    while included < value_area * total and (low_row > 0 or high_row < rows - 1):
        above = totals[high_row + 1] if high_row < rows - 1 else -1.0
        below = totals[low_row - 1] if low_row > 0 else -1.0
        if above >= below:
            high_row += 1
            included += above
        if below >= above:
            low_row -= 1
            included += below

    return {
        "price_low": lo,
        "price_high": hi,
        "row_height": height,
        "rows": [
            {
                "price_low": lo + r * height,
                "price_high": lo + (r + 1) * height,
                "up": up[r],
                "down": down[r],
            }
            for r in range(rows)
        ],
        "poc_row": poc,
        "vah": lo + (high_row + 1) * height,
        "val": lo + low_row * height,
        "total_volume": total,
    }


async def profile_for_range(
    service: BarsService,
    asset_class: AssetClass,
    symbol: str,
    start: int,
    end: int,
    rows: int = 24,
    value_area: float = 0.70,
    regular: bool = False,
) -> dict:
    """The profile for start <= time < end, with the timeframe that was used and whether
    its bars are settled. With `regular`, intraday stock bars count regular hours only."""
    instrument = await service.instrument(asset_class, symbol)
    fits = [tf for tf in CANDIDATES if (end - start) / tf.seconds <= MAX_BARS] or CANDIDATES[-1:]
    used, bars, chosen = fits[-1], [], None
    for timeframe in fits:
        series = Series(asset_class, symbol, timeframe, regular)
        try:
            _, found = await service.range(series, start, end)
        except ValueError:
            continue  # this provider cannot build the timeframe
        used, bars, chosen = timeframe, found, series
        if not found:
            continue
        first = found[0].time
        # A late first bar is fine after a market closure, but not when this
        # timeframe's history simply does not go back as far as the start.
        late = first - start > LATE_BARS * timeframe.seconds
        if not late or await service.has_bars_before(series, first):
            break
    return {
        "timeframe_used": used,
        "volume_kind": instrument.volume_kind,
        # False while the range holds a bar the provider may still change (the current
        # one, or newer ones it is filling in): the profile is then worth asking for again.
        "settled": chosen is None or await service.settled(chosen, end),
        **volume_profile(bars, rows, value_area),
    }
