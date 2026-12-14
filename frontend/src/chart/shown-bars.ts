// Which bars are on screen: the first load of a chart, the newest bars merged into kept
// ones, older pages, live updates, and the bars kept for the owner's list. No DOM: the
// backend calls are handed in, and chart.ts draws what this reports.

import { fetchBars, openStream, type Bar, type BarsKey, type BarsResponse, type Instrument } from '../api/client';
import { BarCache, withFresh } from './bar-cache';
import { LiveFeed, mergeBar, type BarsBackend, type LiveMode } from './live';

const DEFAULT_BARS = 1000;
const MAX_BARS_PER_REQUEST = 5000; // the API's limit
const RETRY_MS = 5000; // after the newest bars could not be fetched

const withinLimits = (count: number): number => Math.min(Math.max(count, DEFAULT_BARS), MAX_BARS_PER_REQUEST);

export type BarsChange =
  | { kind: 'chart' } // another symbol, timeframe or session is on screen
  | { kind: 'bars' } // the same chart: older bars added, or the newest ones replaced
  | { kind: 'bar'; bar: Bar; past: boolean }; // one live bar; `past`: not the last bar

/**
 * One chart on screen. An answer or a live bar changes the screen only while the chart
 * it was asked for is the one on screen.
 */
interface Loaded {
  readonly key: BarsKey;
  readonly instrument: Instrument;
  bars: Bar[];
  hasMore: boolean;
  loadingOlder: boolean;
  live?: LiveFeed;
  /** The newest bars could not be fetched, and `onStale` was told. */
  stale: boolean;
  retry?: number;
}

export class ShownBars {
  /** Called after the bars on screen changed. */
  onChange?: (change: BarsChange) => void;
  /** Called when live updates connect, run, or fall back to polling. */
  onLive?: (mode: LiveMode, detail?: string) => void;
  /**
   * Called with the error when the newest bars of the chart on screen could not be
   * fetched, so recent bars may be missing; the fetch is tried again every 5 s.
   * Called with nothing once it worked.
   */
  onStale?: (error?: unknown) => void;
  private current?: Loaded;
  /** The load under way, if any. Until it ends, the chart on screen stays and stays live. */
  private pending?: object;
  private minBars = DEFAULT_BARS;
  private readonly cache: BarCache;

  constructor(private readonly backend: BarsBackend = { fetch: fetchBars, stream: openStream }) {
    this.cache = new BarCache(backend.fetch);
  }

  /** The chart on screen: the key of the last load that worked, with the provider's symbol. */
  get key(): BarsKey | undefined {
    return this.current?.key;
  }

  get instrument(): Instrument | undefined {
    return this.current?.instrument;
  }

  /** The bars on screen, oldest first. Live updates change this array in place. */
  get bars(): Bar[] {
    return this.current?.bars ?? [];
  }

  /**
   * Load a chart and put it on screen. Bars kept for a listed symbol go on screen at
   * once, and the newest bars are fetched and merged in after.
   * `minBars`: how many bars this chart needs loaded (see `setMinBars`); the chart on
   * screen keeps its own number until this one replaces it.
   * Resolves to `undefined` when a later `show` took over before this one ended.
   * Rejects with ApiError when the load failed; the chart on screen then stays.
   */
  async show(key: BarsKey, minBars = this.minBars): Promise<Instrument | undefined> {
    const wanted = withinLimits(minBars);
    this.remember();
    const kept = this.cache.get(key);
    if (kept) {
      this.pending = undefined;
      this.minBars = wanted;
      void this.refresh(this.put(key, kept));
      return kept.instrument;
    }
    const load = (this.pending = {});
    let response: BarsResponse;
    try {
      response = await this.backend.fetch(key, { limit: wanted });
    } catch (error) {
      if (this.pending !== load) return undefined;
      this.pending = undefined;
      throw error;
    }
    if (this.pending !== load) return undefined;
    this.pending = undefined;
    this.minBars = wanted;
    this.put(key, response);
    return response.instrument;
  }

  /** Keep at least this many bars of the chart on screen loaded, when history allows. */
  setMinBars(count: number): void {
    this.minBars = withinLimits(count);
    this.ensureMinBars();
  }

  /** Fetch the page before the oldest bar, unless there is none or one is on its way. */
  async older(): Promise<void> {
    const chart = this.current;
    const oldest = chart?.bars[0];
    if (!chart || !oldest || !chart.hasMore || chart.loadingOlder) return;
    chart.loadingOlder = true;
    let loaded = false;
    try {
      const response = await this.backend.fetch(chart.key, { end: oldest.time });
      if (chart !== this.current) return;
      // Only bars before the first one: fresh bars merged in meanwhile may reach further back.
      const first = chart.bars[0]?.time ?? Infinity;
      const older = response.bars.filter((bar) => bar.time < first);
      chart.hasMore = response.has_more && response.bars.length > 0;
      if (older.length > 0) {
        loaded = true;
        chart.bars = [...older, ...chart.bars];
        this.onChange?.({ kind: 'bars' });
      }
    } catch {
      // Scrolling again retries; the bars already shown stay.
    } finally {
      chart.loadingOlder = false;
    }
    if (loaded) this.ensureMinBars();
  }

  /** Keep the bars of these symbols in the page (the owner's list), fetched ahead. */
  keep(keys: readonly BarsKey[]): void {
    this.cache.want(keys);
    this.remember(); // the bars on screen, so they are not fetched again
    void this.cache.fill();
  }

  private put(key: BarsKey, response: BarsResponse): Loaded {
    this.current?.live?.stop();
    window.clearTimeout(this.current?.retry);
    const chart: Loaded = {
      key: { ...key, symbol: response.instrument.symbol },
      instrument: response.instrument,
      bars: [...response.bars], // live updates change these; not the kept copy
      hasMore: response.has_more,
      loadingOlder: false,
      stale: false,
    };
    this.current = chart;
    chart.live = new LiveFeed(
      chart.key,
      () => chart.bars.at(-1)?.time,
      (bar) => {
        if (chart !== this.current) return;
        const merge = mergeBar(chart.bars, bar);
        if (merge !== 'ignore') this.onChange?.({ kind: 'bar', bar, past: merge === 'history' });
      },
      (mode, detail) => this.onLive?.(mode, detail),
      this.backend,
    );
    this.onChange?.({ kind: 'chart' });
    return chart;
  }

  /**
   * Merge the newest bars into the chart's. If the fetch fails the chart stays as it is,
   * `onStale` is told, and it is tried again for as long as the chart is on screen.
   */
  private async refresh(chart: Loaded): Promise<void> {
    window.clearTimeout(chart.retry);
    let fresh: BarsResponse;
    try {
      fresh = await this.backend.fetch(chart.key, { limit: this.minBars });
    } catch (error) {
      if (chart !== this.current) return;
      chart.stale = true;
      this.onStale?.(error);
      chart.retry = window.setTimeout(() => void this.refresh(chart), RETRY_MS);
      return;
    }
    if (chart !== this.current) return;
    const first = fresh.bars[0];
    if (first) {
      chart.bars = withFresh(chart.bars, fresh.bars);
      if (chart.bars[0] === first) chart.hasMore = fresh.has_more; // no older kept bars before it
      this.onChange?.({ kind: 'bars' });
    }
    if (chart.stale) {
      chart.stale = false;
      this.onStale?.();
    }
  }

  private ensureMinBars(): void {
    const count = this.current?.bars.length ?? 0;
    if (count > 0 && count < this.minBars) void this.older();
  }

  /** Keep the bars on screen, with live and older history, if their symbol is listed. */
  private remember(): void {
    const chart = this.current;
    if (!chart) return;
    const { key, instrument, bars, hasMore } = chart;
    this.cache.put(key, { instrument, timeframe: key.timeframe, bars, has_more: hasMore });
  }
}
