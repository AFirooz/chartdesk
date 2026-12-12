// Horizontal line: one price across the whole chart, or a ray to the right from
// the time it was placed at.

import { formatPrice } from '../chart/price';
import { HIT_DISTANCE, type Tool, type View } from './geometry';
import type { Kind } from './kind';
import { applyStroke, crisp, resolveStyle } from './style';
import type { Drawing } from './types';

type HLine = Extract<Drawing, { kind: 'hline' }>;

/** Left end on screen: the ray's start, or the pane's left edge. null = off-screen right. */
function startX(line: HLine, view: View): number | null {
  if (line.extend !== 'right' || line.time === undefined) return 0;
  const x = view.x(line.time);
  if (x === null) return null;
  return x > view.width ? null : Math.max(x, 0);
}

export const hlineTool: Tool<HLine> = {
  clicks: 1,
  create: (id, [a]) => ({ id, kind: 'hline', price: a!.price, time: a!.time }),
  // A ray's handle is its start; a full line's sits near the right edge. Either way
  // the line can also be dragged anywhere along it.
  handles: (line, view) => {
    const y = view.y(line.price);
    if (y === null) return [];
    if (line.extend === 'right' && line.time !== undefined) {
      const x = view.x(line.time);
      return x === null ? [] : [{ x, y }];
    }
    return [{ x: view.width - 40, y }];
  },
  moveHandle: (line, _handle, to) =>
    line.extend === 'right' ? { ...line, price: to.price, time: to.time } : { ...line, price: to.price },
  hit: (line, view, at) => {
    const y = view.y(line.price);
    const x = startX(line, view);
    return y !== null && x !== null && at.x >= x - HIT_DISTANCE && Math.abs(at.y - y) <= HIT_DISTANCE;
  },
  draw: (context, line, view) => {
    const y = view.y(line.price);
    const x = startX(line, view);
    if (y === null || x === null) return;
    const style = resolveStyle(line);
    applyStroke(context, style);
    context.beginPath();
    context.moveTo(x, crisp(y, style.width));
    context.lineTo(view.width, crisp(y, style.width));
    context.stroke();
    context.setLineDash([]);
  },
};

export const hlineKind: Kind<HLine> = {
  name: 'Horizontal line',
  settings: ['style', 'extend'],
  optional: ['time', 'extend'],
  wellFormed: (item) => Number.isFinite(item.price),
  // A ray needs the time it starts at.
  options: (item) => {
    if (!Number.isFinite(item.time)) return {};
    return item.extend === 'right' ? { time: item.time, extend: 'right' } : { time: item.time };
  },
  move: (line, shift) => ({
    ...line,
    price: shift.price(line.price),
    ...(line.time === undefined ? {} : { time: shift.time(line.time) }),
  }),
  // Made a ray, but drawn before rays existed: it starts at mid-screen.
  edited: (line, middle) =>
    line.extend === 'right' && line.time === undefined ? { ...line, time: middle() } : line,
  describe: (line, precision) => formatPrice(line.price, precision),
  priceLabel: (line) => line.price,
  tool: () => hlineTool,
};
