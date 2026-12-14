// Live updates of the last bar: the backend's stream, or polling when it fails.

import { fetchBars, openStream, type Bar, type BarsKey } from '../api/client';
import { stepOf } from './step';

const POLL_MS = 5000;
const RETRY_STREAM_MS = 60_000; // while polling, try the stream again this often
const MAX_BARS_PER_REQUEST = 5000;

export type Merge = 'append' | 'update' | 'history' | 'ignore';

/**
 * Put a bar into ascending `bars` (changed in place): a newer time is a new bar, the
 * last time replaces the last bar, an older time that exists replaces that bar.
 */
export function mergeBar(bars: Bar[], bar: Bar): Merge {
  const last = bars.at(-1);
  if (!last || bar.time > last.time) {
    bars.push(bar);
    return 'append';
  }
  if (bar.time === last.time) {
    bars[bars.length - 1] = bar;
    return 'update';
  }
  let lo = 0;
  let hi = bars.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const time = bars[mid]!.time;
    if (time === bar.time) {
      bars[mid] = bar;
      return 'history';
    }
    if (time < bar.time) lo = mid + 1;
    else hi = mid - 1;
  }
  return 'ignore'; // older than anything loaded, or a gap that history does not have
}

export type LiveMode = 'connecting' | 'live' | 'polling';

/** The backend calls for bars. Handed in, so that tests can stand in for the backend. */
export interface BarsBackend {
  fetch: typeof fetchBars;
  stream: typeof openStream;
}

export class LiveFeed {
  private mode?: LiveMode;
  private closeStream?: () => void;
  private pollTimer?: number;
  private retryTimer?: number;
  private stopped = false;

  constructor(
    private readonly target: BarsKey,
    /** Time of the newest bar the chart holds. */
    private readonly lastTime: () => number | undefined,
    private readonly onBar: (bar: Bar) => void,
    private readonly onMode: (mode: LiveMode, detail?: string) => void,
    private readonly backend: BarsBackend = { fetch: fetchBars, stream: openStream },
  ) {
    this.setMode('connecting');
    this.connect();
  }

  stop(): void {
    this.stopped = true;
    this.closeStream?.();
    window.clearInterval(this.pollTimer);
    window.clearTimeout(this.retryTimer);
  }

  private setMode(mode: LiveMode, detail?: string): void {
    if (mode === this.mode) return;
    this.mode = mode;
    this.onMode(mode, detail);
  }

  private connect(): void {
    this.closeStream = this.backend.stream(
      this.target,
      (bar) => {
        if (this.stopped) return;
        window.clearInterval(this.pollTimer);
        this.pollTimer = undefined;
        this.setMode('live');
        this.onBar(bar);
      },
      (error) => {
        if (this.stopped) return;
        this.startPolling(error.message);
        this.retryTimer = window.setTimeout(() => this.connect(), RETRY_STREAM_MS);
      },
    );
  }

  private startPolling(reason: string): void {
    this.setMode('polling', reason);
    if (this.pollTimer !== undefined) return;
    this.pollTimer = window.setInterval(() => void this.poll(), POLL_MS);
    void this.poll();
  }

  private async poll(): Promise<void> {
    const last = this.lastTime();
    // Enough bars to cover the time since the newest one, e.g. after the laptop slept.
    const behind =
      last === undefined
        ? 2
        : Math.ceil(stepOf(this.target.timeframe).between(last, Date.now() / 1000)) + 2;
    const limit = Math.min(Math.max(behind, 2), MAX_BARS_PER_REQUEST);
    try {
      const response = await this.backend.fetch(this.target, { limit });
      if (this.stopped) return;
      for (const bar of response.bars) {
        if (last === undefined || bar.time >= last) this.onBar(bar);
      }
    } catch {
      // The next poll tries again.
    }
  }
}
