// Quotes for the symbol list (last price, change since the previous daily close),
// fetched again and again while the list is on screen.

import { fetchQuotes, symbolKey, type AssetClass, type Quote, type SymbolRef } from '../api/client';

const QUOTE_MS = 5_000;
// Slower for stocks. Set per asset class because the frontend never knows the provider:
// 15 s keeps the stock provider in config.toml today within its requests-a-minute quota,
// with room for the chart (PLAN.md F3). Another stock provider means another look at it.
const QUOTE_MS_BY_CLASS: Partial<Record<AssetClass, number>> = { equity: 15_000 };

export class QuotePoller {
  private readonly quotes = new Map<string, Quote>();
  private readonly fetchedAt = new Map<AssetClass, number>(); // last successful round
  private request?: AbortController;

  /**
   * `wanted`: the symbols to fetch now; none while the list is hidden.
   * `onQuotes`: new quotes arrived for these symbols.
   */
  constructor(
    private readonly wanted: () => readonly SymbolRef[],
    private readonly onQuotes: (items: readonly SymbolRef[]) => void,
  ) {
    window.setInterval(() => this.refresh(false), QUOTE_MS);
    document.addEventListener('visibilitychange', () => this.refresh());
  }

  /** The newest quote fetched for the symbol. */
  get(item: SymbolRef): Quote | undefined {
    return this.quotes.get(symbolKey(item));
  }

  /** Fetch the wanted quotes, unless the page is hidden. A timed round (`all` false)
   * skips asset classes fetched more recently than their interval. */
  refresh(all = true): void {
    if (document.hidden) return;
    const now = Date.now();
    const due = ({ assetClass }: SymbolRef): boolean =>
      all || now - (this.fetchedAt.get(assetClass) ?? 0) >= (QUOTE_MS_BY_CLASS[assetClass] ?? QUOTE_MS) - 500;
    const items = this.wanted().filter(due);
    if (items.length === 0) return;
    this.request?.abort();
    const request = new AbortController();
    this.request = request;
    fetchQuotes(items, request.signal)
      .then((quotes) => {
        items.forEach((item, i) => {
          const quote = quotes[i];
          if (quote) this.quotes.set(symbolKey(item), quote);
          this.fetchedAt.set(item.assetClass, now);
        });
        this.onQuotes(items);
      })
      .catch(() => {
        // offline or aborted: keep the last numbers; the next round tries again
      })
      .finally(() => {
        if (this.request === request) this.request = undefined;
      });
  }
}
