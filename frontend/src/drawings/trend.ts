// Where a trend line runs on screen: between its anchors and past them when
// extended. Every drawing follows the chart, as on TradingView: straight on screen
// in log and linear mode alike, so toggling the scale changes the prices it passes.

import { HIT_DISTANCE, distanceToSegment, type Pixel, type View } from './geometry';
import type { Anchor, Extend } from './store';

export type Space = 'log' | 'linear';

const MARGIN = 10; // px drawn past each edge, so a line ends off-screen, not at the edge

export interface TrendLike {
  a: Anchor;
  b: Anchor;
  extend?: Extend;
}

/** The line as runs of connected screen points (one run of two points). Empty when an anchor cannot be placed. */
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

  const y0 = view.y(left.price);
  const y1 = view.y(right.price);
  if (y0 === null || y1 === null) return [];
  const yAt = (x: number): number => y0 + ((y1 - y0) * (x - x0)) / (x1 - x0);
  return [[{ x: from, y: yAt(from) }, { x: to, y: yAt(to) }]];
}

export function hitPath(runs: Pixel[][], at: Pixel): boolean {
  return runs.some((run) =>
    run.slice(1).some((point, i) => distanceToSegment(at, run[i]!, point) <= HIT_DISTANCE),
  );
}
