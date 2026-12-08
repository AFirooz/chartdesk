// Pure helpers shared by the drawing tools: time <-> bar index, and hit distances.

import type { Bar } from '../api/client';
import type { Anchor } from './store';

/** What a tool needs to turn data coordinates into pixels. null = cannot be placed. */
export interface View {
  x(time: number): number | null;
  y(price: number): number | null;
  width: number;
  height: number;
  barWidth: number; // pixels from one bar to the next
}

export interface Pixel {
  x: number;
  y: number;
}

/** How one kind of drawing is created, drawn, hit and edited. */
export interface Tool<D> {
  /** Clicks needed to create one. */
  clicks: 1 | 2;
  /** `step` is the chart's timeframe in seconds. */
  create(id: string, anchors: Anchor[], step: number): D;
  /** Grab points, in a fixed order. */
  handles(drawing: D, view: View): Pixel[];
  /** The drawing with one handle moved to a new anchor. */
  moveHandle(drawing: D, handle: number, to: Anchor, step: number): D;
  hit(drawing: D, view: View, at: Pixel): boolean;
  draw(context: CanvasRenderingContext2D, drawing: D, view: View): void;
}

export const HIT_DISTANCE = 6; // pixels
export const COLOR = '#00bcd4';

/**
 * Index of the bar that contains `time`. Times outside the loaded bars are placed by
 * stepping the timeframe, so the result can be negative or past the last bar.
 * A time inside a gap (a closed market) belongs to the bar before the gap.
 */
export function timeToIndex(bars: Bar[], step: number, time: number): number {
  const count = bars.length;
  if (count === 0) return 0;
  const first = bars[0]!.time;
  const last = bars[count - 1]!.time;
  if (time >= last) return count - 1 + Math.floor((time - last) / step);
  if (time < first) return -Math.ceil((first - time) / step);
  let low = 0;
  let high = count - 1;
  while (low < high) {
    const middle = (low + high + 1) >> 1;
    if (bars[middle]!.time <= time) low = middle;
    else high = middle - 1;
  }
  return low;
}

/** The open time of the bar at `index`; the inverse of timeToIndex on bar times. */
export function indexToTime(bars: Bar[], step: number, index: number): number {
  const count = bars.length;
  if (count === 0) return 0;
  const i = Math.round(index);
  if (i >= count) return bars[count - 1]!.time + (i - count + 1) * step;
  if (i < 0) return bars[0]!.time + i * step;
  return bars[i]!.time;
}

export function distanceToSegment(p: Pixel, a: Pixel, b: Pixel): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lengthSquared = dx * dx + dy * dy;
  const t =
    lengthSquared === 0
      ? 0
      : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / lengthSquared));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

/** Pixel position of an anchor, or null when it cannot be placed. */
export function place(anchor: Anchor, view: View): Pixel | null {
  const x = view.x(anchor.time);
  const y = view.y(anchor.price);
  return x === null || y === null ? null : { x, y };
}
