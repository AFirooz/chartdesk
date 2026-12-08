// Horizontal line: one price, drawn across the whole chart.

import { COLOR, HIT_DISTANCE, type Tool } from './geometry';
import type { Drawing } from './store';

type HLine = Extract<Drawing, { kind: 'hline' }>;

export const hlineTool: Tool<HLine> = {
  clicks: 1,
  create: (id, [a]) => ({ id, kind: 'hline', price: a!.price }),
  // One handle near the right edge; the line can also be dragged anywhere along it.
  handles: (line, view) => {
    const y = view.y(line.price);
    return y === null ? [] : [{ x: view.width - 40, y }];
  },
  moveHandle: (line, _handle, to) => ({ ...line, price: to.price }),
  hit: (line, view, at) => {
    const y = view.y(line.price);
    return y !== null && Math.abs(at.y - y) <= HIT_DISTANCE;
  },
  draw: (context, line, view) => {
    const y = view.y(line.price);
    if (y === null) return;
    context.strokeStyle = COLOR;
    context.lineWidth = 1;
    context.beginPath();
    context.moveTo(0, Math.round(y) + 0.5);
    context.lineTo(view.width, Math.round(y) + 0.5);
    context.stroke();
  },
};
