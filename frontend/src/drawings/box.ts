// Box: a rectangle between two opposite (time, price) corners.

import { HIT_DISTANCE, place, type Pixel, type Tool, type View } from './geometry';
import { shiftAnchor, type Kind } from './kind';
import { applyStroke, crisp, isFillClear, resolveStyle, rgba } from './style';
import { isAnchor, type Drawing } from './types';

type Box = Extract<Drawing, { kind: 'box' }>;

function corners(box: Box, view: View): [Pixel, Pixel] | null {
  const a = place(box.a, view);
  const b = place(box.b, view);
  return a && b ? [a, b] : null;
}

export const boxTool: Tool<Box> = {
  clicks: 2,
  create: (id, [a, b]) => ({ id, kind: 'box', a: a!, b: b! }),
  // Four corners: a, b, then the two mixed ones (a's time with b's price, and the reverse).
  handles: (box, view) => {
    const placed = corners(box, view);
    if (!placed) return [];
    const [a, b] = placed;
    return [a, b, { x: a.x, y: b.y }, { x: b.x, y: a.y }];
  },
  moveHandle: (box, handle, to) => {
    if (handle === 0) return { ...box, a: to };
    if (handle === 1) return { ...box, b: to };
    if (handle === 2) {
      return {
        ...box,
        a: { time: to.time, price: box.a.price },
        b: { time: box.b.time, price: to.price },
      };
    }
    return {
      ...box,
      a: { time: box.a.time, price: to.price },
      b: { time: to.time, price: box.b.price },
    };
  },
  // Inside counts only while the fill shows; a transparent box is picked by its edge,
  // so clicks inside reach whatever is under it.
  hit: (box, view, at) => {
    const placed = corners(box, view);
    if (!placed) return false;
    const [a, b] = placed;
    const left = Math.min(a.x, b.x);
    const right = Math.max(a.x, b.x);
    const top = Math.min(a.y, b.y);
    const bottom = Math.max(a.y, b.y);
    const near =
      at.x >= left - HIT_DISTANCE &&
      at.x <= right + HIT_DISTANCE &&
      at.y >= top - HIT_DISTANCE &&
      at.y <= bottom + HIT_DISTANCE;
    if (!near || !isFillClear(box)) return near;
    const inside =
      at.x > left + HIT_DISTANCE &&
      at.x < right - HIT_DISTANCE &&
      at.y > top + HIT_DISTANCE &&
      at.y < bottom - HIT_DISTANCE;
    return !inside;
  },
  draw: (context, box, view) => {
    const placed = corners(box, view);
    if (!placed) return;
    const [a, b] = placed;
    const style = resolveStyle(box);
    const x = crisp(Math.min(a.x, b.x), style.width);
    const y = crisp(Math.min(a.y, b.y), style.width);
    const width = Math.round(Math.abs(b.x - a.x));
    const height = Math.round(Math.abs(b.y - a.y));
    context.fillStyle = rgba(style.fill, style.fillOpacity);
    context.fillRect(x, y, width, height);
    applyStroke(context, style);
    context.strokeRect(x, y, width, height);
    context.setLineDash([]);
  },
};

export const boxKind: Kind<Box> = {
  name: 'Box',
  settings: ['style'],
  optional: [],
  wellFormed: (item) => isAnchor(item.a) && isAnchor(item.b),
  options: () => ({}),
  move: (box, shift) => ({ ...box, a: shiftAnchor(box.a, shift), b: shiftAnchor(box.b, shift) }),
  tool: () => boxTool,
};
