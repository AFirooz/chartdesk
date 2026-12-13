# A provider's prices are never changed

Bars reach the chart, the indicators and the volume profile exactly as the provider sent them, bad prints included (owner, 2026-12-09). No heuristic can reliably tell a bad print from a real spike, and an analysis built on edited prices cannot be trusted. A bad print may be handled in the view only.

## Considered options

- **Cut impossible wicks in the backend.** Built first, for Coinbase's BTC/USD daily bar of 2017-04-15 (a low of 0.06 between an open and a close near 1,175), which flattened the log chart. Rejected by the owner and removed.
- **As built:** only the axis fit ignores a wick more than 10 times beyond the bar's open and close (`frontend/src/chart/autoscale.ts`). The wick is still drawn and the data is untouched.

## Consequences

- Split adjustment, which the provider applies on request, is the one exception: without it a split shows as a price gap. Prices are not adjusted for dividends.
- A bad wick under the threshold stays on the chart as the provider sent it (Alpaca's NVDA daily bar of 2024-06-10).
- Folding bars into coarser ones (4h, weekly, monthly, regular hours) is not a price change: first open, highest high, lowest low, last close, summed volume.
