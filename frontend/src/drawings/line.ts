// Trend line: between two (time, price) anchors, optionally extended past either
// end, straight on screen in either price scale.

import { HIT_DISTANCE, distanceToSegment, place, type Tool } from './geometry';
import { shiftAnchor, type Kind } from './kind';
import { applyStroke, resolveStyle } from './style';
import { trendSegment } from './trend';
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
  hit: (line, view, at) => {
    const ends = trendSegment(line, view);
    return ends !== null && distanceToSegment(at, ...ends) <= HIT_DISTANCE;
  },
  draw: (context, line, view) => {
    const ends = trendSegment(line, view);
    if (!ends) return;
    applyStroke(context, resolveStyle(line));
    context.beginPath();
    context.moveTo(ends[0].x, ends[0].y);
    context.lineTo(ends[1].x, ends[1].y);
    context.stroke();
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
