# Bars are cached in memory only, and only once the provider says they are settled

The bars service keeps bars in memory and nothing on disk. It caches only bars below `DataProvider.settled_before(timeframe, now)`. The first version guessed from the clock (any bar older than one timeframe was final), which cached Alpaca bars that were still being filled in, so a wrong bar could stay on the chart until the backend restarted. Only the provider knows when its bars stop changing, so the question went into the protocol (owner's approval, 2026-12-12) instead of a per-provider guess in the service.

## Considered options

- **A cache file or database of bars.** Rejected: it helps only after a backend restart, split-adjusted stock history in it goes stale after a split, and it would put real market data on disk next to a public repo. Look again only when the memory cache is measurably slow.
- **A longer fixed delay in the service.** Rejected: it is a provider's rule hidden in product code (ADR 0001), and wrong for the next provider.

## Consequences

- The current bar is never cached, and neither is a bar the provider is still filling in (Alpaca: everything from the bar that holds the 15-minute cut-off; see ADR 0012).
- The cache holds the provider's native bars. Built timeframes and regular-hours bars (ADR 0013) are built from it on each request, so they share one cache.
- The browser also keeps bars, for the symbols in the list only and in the page's memory only (`frontend/src/chart/bar-cache.ts`). Opening a kept chart draws it at once, then always fetches the newest bars and merges them in, so kept bars are never the last word. If that fetch fails, the chart says that recent bars may be missing and tries again every 5 s.
