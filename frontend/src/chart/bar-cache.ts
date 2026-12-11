// Bars of the symbols in the owner's list, kept in the page, so that switching to one
// draws at once; the chart then fetches the newest bars and merges them in.
// Fetched one at a time in the background, never more than the list holds.

import { fetchBars, type AssetClass, type Bar, type BarsResponse, type Session, type Timeframe } from '../api/client';

export interface BarsKey {
  assetClass: AssetClass;
  symbol: string;
  timeframe: Timeframe;
  session: Session;
}

const KEPT_BARS = 5000; // the newest bars kept per symbol
const WARM_BARS = 1000; // fetched ahead for a symbol not opened yet

const idOf = (key: BarsKey): string => `${key.assetClass}:${key.symbol}:${key.timeframe}:${key.session}`;

/**
 * `old` with the `fresh` bars in place of the same times. Bars older than `fresh` stay
 * when they reach it (no gap), and so do newer live bars that came after the fetch.
 */
export function withFresh(old: readonly Bar[], fresh: readonly Bar[]): Bar[] {
  const first = fresh[0];
  const last = fresh.at(-1);
  if (!first || !last) return [...old];
  if (old.length === 0 || old.at(-1)!.time < first.time) return [...fresh];
  return [...old.filter((b) => b.time < first.time), ...fresh, ...old.filter((b) => b.time > last.time)];
}

export class BarCache {
  private readonly kept = new Map<string, BarsResponse>();
  private wanted = new Map<string, BarsKey>();
  private readonly failed = new Set<string>(); // not fetched ahead again until opened
  private warming = false;

  constructor(private readonly fetch = fetchBars) {}

  get(key: BarsKey): BarsResponse | undefined {
    return this.kept.get(idOf(key));
  }

  /** Keep these bars if the key is wanted; the newest `KEPT_BARS` only. */
  put(key: BarsKey, response: BarsResponse): void {
    const id = idOf(key);
    if (!this.wanted.has(id)) return;
    this.failed.delete(id);
    const trimmed = response.bars.length > KEPT_BARS;
    this.kept.set(id, {
      ...response,
      bars: trimmed ? response.bars.slice(-KEPT_BARS) : response.bars,
      has_more: response.has_more || trimmed,
    });
  }

  /** Keep only these keys from now on. */
  want(keys: readonly BarsKey[]): void {
    this.wanted = new Map(keys.map((key) => [idOf(key), key]));
    for (const id of this.kept.keys()) if (!this.wanted.has(id)) this.kept.delete(id);
  }

  /** Fetch the wanted keys not kept yet, one after another. */
  async fill(): Promise<void> {
    if (this.warming) return; // the running loop picks up new keys
    this.warming = true;
    try {
      for (;;) {
        const next = [...this.wanted].find(([id]) => !this.kept.has(id) && !this.failed.has(id));
        if (!next) return;
        const [id, key] = next;
        try {
          this.put(key, await this.fetch(key.assetClass, key.symbol, key.timeframe, undefined, WARM_BARS, key.session));
        } catch {
          this.failed.add(id);
        }
      }
    } finally {
      this.warming = false;
    }
  }
}
