// Horizontal line: one price across the whole chart, or a ray to the right from
// the time it was placed at.

import { HIT_DISTANCE, type Tool, type View } from './geometry';
import type { Drawing } from './store';
import { applyStroke, crisp, resolveStyle } from './style';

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
