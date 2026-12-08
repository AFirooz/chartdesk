// Box: a rectangle between two opposite (time, price) corners.

import { COLOR, HIT_DISTANCE, place, type Pixel, type Tool, type View } from './geometry';
import type { Drawing } from './store';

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
  hit: (box, view, at) => {
    const placed = corners(box, view);
    if (!placed) return false;
    const [a, b] = placed;
    return (
      at.x >= Math.min(a.x, b.x) - HIT_DISTANCE &&
      at.x <= Math.max(a.x, b.x) + HIT_DISTANCE &&
      at.y >= Math.min(a.y, b.y) - HIT_DISTANCE &&
      at.y <= Math.max(a.y, b.y) + HIT_DISTANCE
    );
  },
  draw: (context, box, view) => {
    const placed = corners(box, view);
    if (!placed) return;
    const [a, b] = placed;
    const x = Math.min(a.x, b.x);
    const y = Math.min(a.y, b.y);
    const width = Math.abs(b.x - a.x);
    const height = Math.abs(b.y - a.y);
    context.fillStyle = 'rgba(0, 188, 212, 0.12)';
    context.fillRect(x, y, width, height);
    context.strokeStyle = COLOR;
    context.lineWidth = 1;
    context.strokeRect(Math.round(x) + 0.5, Math.round(y) + 0.5, width, height);
  },
};
