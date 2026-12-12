// Trend line: between two (time, price) anchors, optionally extended past either
// end, straight on screen in either price scale.

import { place, type Tool } from './geometry';
import { shiftAnchor, type Kind } from './kind';
import { applyStroke, resolveStyle } from './style';
import { hitPath, trendPath } from './trend';
import { EXTENDS, isAnchor, type Drawing } from './types';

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
  hit: (line, view, at) => hitPath(trendPath(line, view), at),
  draw: (context, line, view) => {
    applyStroke(context, resolveStyle(line));
    for (const run of trendPath(line, view)) {
      context.beginPath();
      context.moveTo(run[0]!.x, run[0]!.y);
      for (const point of run.slice(1)) context.lineTo(point.x, point.y);
      context.stroke();
    }
    context.setLineDash([]);
  },
};

export const lineKind: Kind<Line> = {
  name: 'Trend line',
  settings: ['style', 'extend'],
  optional: ['extend'],
  wellFormed: (item) => isAnchor(item.a) && isAnchor(item.b),
  options: (item) =>
    item.extend !== undefined && EXTENDS.includes(item.extend) && item.extend !== 'none'
      ? { extend: item.extend }
      : {},
  move: (line, shift) => ({ ...line, a: shiftAnchor(line.a, shift), b: shiftAnchor(line.b, shift) }),
  tool: () => lineTool,
};
