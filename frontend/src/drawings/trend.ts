// Where a trend line runs on screen: between its anchors, past them when extended,
// and straight in its linked price space (PLAN.md F2, "Scale link").
//
// A line straight in the chart's own space is a straight segment on screen. A line
// linked to the other space is a curve: its price is interpolated in the linked
// space at each sampled x. x is linear in bar index on the time scale, so the share
// of the way from one anchor to the other is the share of the x distance.

import { HIT_DISTANCE, distanceToSegment, type Pixel, type View } from './geometry';
import type { Anchor, Extend, ScaleLink } from './store';

export type Space = 'log' | 'linear';

const MARGIN = 10; // px drawn past each edge, so a line ends off-screen, not at the edge
const SAMPLE_PX = 4;

export function spaceOf(scale: ScaleLink | undefined, chartLog: boolean): Space {
  if (scale === 'log' || scale === 'linear') return scale;
  return chartLog ? 'log' : 'linear';
}

/** The price `share` of the way from `from` (0) to `to` (1), straight in `space`. */
export function interpolate(from: number, to: number, share: number, space: Space): number {
  if (space === 'log' && from > 0 && to > 0) return from * (to / from) ** share;
  return from + (to - from) * share;
}

export interface TrendLike {
  a: Anchor;
  b: Anchor;
  extend?: Extend;
  scale?: ScaleLink;
}

/**
 * The line as runs of connected screen points. A straight line is one run of two
 * points; a curve has many. A curve breaks where it has no screen position, e.g. a
 * linear extension below zero on a log chart. Empty when an anchor cannot be placed.
 */
export function trendPath(line: TrendLike, view: View): Pixel[][] {
  const xa = view.x(line.a.time);
  const xb = view.x(line.b.time);
  if (xa === null || xb === null) return [];
  const [left, right] = xa <= xb ? [line.a, line.b] : [line.b, line.a];
  const x0 = Math.min(xa, xb);
  const x1 = Math.max(xa, xb);
  const extend = line.extend ?? 'none';
  const from = extend === 'left' || extend === 'both' ? -MARGIN : x0;
  const to = extend === 'right' || extend === 'both' ? view.width + MARGIN : x1;

  if (x0 === x1) {
    // Both anchors on one bar: a vertical segment, never extended.
    const ya = view.y(left.price);
    const yb = view.y(right.price);
    return ya === null || yb === null ? [] : [[{ x: x0, y: ya }, { x: x1, y: yb }]];
  }

  const space = spaceOf(line.scale, view.log);
  if (space === (view.log ? 'log' : 'linear')) {
    const y0 = view.y(left.price);
    const y1 = view.y(right.price);
    if (y0 === null || y1 === null) return [];
    const yAt = (x: number): number => y0 + ((y1 - y0) * (x - x0)) / (x1 - x0);
    return [[{ x: from, y: yAt(from) }, { x: to, y: yAt(to) }]];
  }

  // A curve. Only the visible part is sampled; anchors far off-screen cost nothing.
  const start = Math.max(from, -MARGIN);
  const end = Math.min(to, view.width + MARGIN);
  if (start > end) return [];
  const runs: Pixel[][] = [];
  let run: Pixel[] = [];
  const add = (x: number): void => {
    const price = interpolate(left.price, right.price, (x - x0) / (x1 - x0), space);
    const y = view.log && price <= 0 ? null : view.y(price);
    if (y === null || !Number.isFinite(y)) {
      if (run.length > 1) runs.push(run);
      run = [];
      return;
    }
    run.push({ x, y });
  };
  for (let x = start; x < end; x += SAMPLE_PX) add(x);
  add(end);
  if (run.length > 1) runs.push(run);
  return runs;
}

export function hitPath(runs: Pixel[][], at: Pixel): boolean {
  return runs.some((run) =>
    run.slice(1).some((point, i) => distanceToSegment(at, run[i]!, point) <= HIT_DISTANCE),
  );
}
