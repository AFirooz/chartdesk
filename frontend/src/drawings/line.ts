// Trend line: a segment between two (time, price) anchors.

import { COLOR, HIT_DISTANCE, distanceToSegment, place, type Tool } from './geometry';
import type { Drawing } from './store';

type Line = Extract<Drawing, { kind: 'line' }>;

export const lineTool: Tool<Line> = {
  clicks: 2,
  create: (id, [a, b]) => ({ id, kind: 'line', a: a!, b: b! }),
  handles: (line, view) => {
    const a = place(line.a, view);
    const b = place(line.b, view);
    return a && b ? [a, b] : [];
  },
  moveHandle: (line, handle, to) => (handle === 0 ? { ...line, a: to } : { ...line, b: to }),
  hit: (line, view, at) => {
    const a = place(line.a, view);
    const b = place(line.b, view);
    return !!a && !!b && distanceToSegment(at, a, b) <= HIT_DISTANCE;
  },
  draw: (context, line, view) => {
    const a = place(line.a, view);
    const b = place(line.b, view);
    if (!a || !b) return;
    context.strokeStyle = COLOR;
    context.lineWidth = 2;
    context.beginPath();
    context.moveTo(a.x, a.y);
    context.lineTo(b.x, b.y);
    context.stroke();
  },
};
