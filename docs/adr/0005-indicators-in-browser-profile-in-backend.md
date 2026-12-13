# Indicators are computed in the browser, the volume profile in the backend

An indicator is a pure function of the bars the chart has loaded, so it runs in the frontend and is recomputed on every change with no round trip. The volume profile needs finer bars than the chart shows (the finest timeframe that gives at most 5,000 bars for the range, 1m first), so the backend computes it and the frontend only draws it.

## Consequences

- A profile is saved as its start, end and options only, and recomputed on load.
- The backend says whether the bars in the range are settled (ADR 0003). While they are not, the frontend asks for the profile again every minute, so a profile over the current bar follows the candles and picks up Alpaca's corrected volume (ADR 0012).
- The profile is an approximation by design: a bar's volume is spread evenly over its low-to-high span and counted as "up" when close >= open, because no source gives per-trade direction cheaply. It is deterministic and unit-tested; matching TradingView's numbers is not a goal.
- The response names the timeframe that was used and the profile shows it. FX profiles are labelled "tick volume", because spot FX has no true volume.
- The range is `start <= time < end` with an exclusive end, so one saved range means the same bars on every timeframe.
