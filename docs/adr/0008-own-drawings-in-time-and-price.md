# Drawings are our own, stored as time and price

The trend line, horizontal line, box and volume profile are one mechanism of ours on Lightweight Charts series primitives. A drawing is stored as time and price anchors, never pixels, so it survives zoom, scroll, a timeframe change and the log toggle.

The npm package `lightweight-charts-drawing` (MIT, works with v5) was considered and not used (2026-12-07). The volume profile needs its own placing, selecting, dragging and saving anyway, and one mechanism for four tools is less code than two. The package is also 2.9 MB for two shapes and has one anonymous maintainer, a poor fit for an app that holds broker credentials.

## Consequences

- A drawing always follows the chart's scale: a trend line is straight on screen in both linear and log, through the same two anchors, so the prices it passes through between them change with the toggle. A per-drawing "scale link" (straight in log space, drawn as a curve on a linear chart) was built and removed by the owner on 2026-12-10: one behaviour, no setting.
- An anchor seen on a coarser timeframe sits on the bar that contains its time.
