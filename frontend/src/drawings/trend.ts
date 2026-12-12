// Where a trend line runs on screen: between its anchors and past them when
// extended. Every drawing follows the chart, as on TradingView: straight on screen
// in log and linear mode alike, so toggling the scale changes the prices it passes.

import type { Pixel, View } from './geometry';
import type { Anchor, Extend } from './types';

const MARGIN = 10; // px drawn past each edge, so a line ends off-screen, not at the edge

/** The line's two ends on screen, left first. Null when an anchor cannot be placed. */
export function trendSegment(
  line: { a: Anchor; b: Anchor; extend?: Extend },
  view: View,
): [Pixel, Pixel] | null {
  const xa = view.x(line.a.time);
  const xb = view.x(line.b.time);
  if (xa === null || xb === null) return null;
  const [left, right] = xa <= xb ? [line.a, line.b] : [line.b, line.a];
  const x0 = Math.min(xa, xb);
  const x1 = Math.max(xa, xb);
  const y0 = view.y(left.price);
  const y1 = view.y(right.price);
  if (y0 === null || y1 === null) return null;
  // Both anchors on one bar: a vertical segment, never extended.
  if (x0 === x1) return [{ x: x0, y: y0 }, { x: x1, y: y1 }];

  const extend = line.extend ?? 'none';
  const from = extend === 'left' || extend === 'both' ? -MARGIN : x0;
  const to = extend === 'right' || extend === 'both' ? view.width + MARGIN : x1;
  const yAt = (x: number): number => y0 + ((y1 - y0) * (x - x0)) / (x1 - x0);
  return [{ x: from, y: yAt(from) }, { x: to, y: yAt(to) }];
}
