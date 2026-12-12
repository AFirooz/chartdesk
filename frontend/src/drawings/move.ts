// Moving a whole drawing: every anchor shifts by the same number of bars and the
// same price change. The price change is a ratio in log space (the same distance
// on a log chart) and a difference in linear space.

import type { Step } from '../chart/step';
import { kindOf } from './kinds';
import type { Space } from './trend';
import type { Drawing } from './types';

/** The price change the mouse made from `from` to `to`, as a function of price. */
export function priceShift(space: Space, from: number, to: number): (price: number) => number {
  if (space === 'log' && from > 0 && to > 0) return (price) => price * (to / from);
  return (price) => price + (to - from);
}

/**
 * The drawing moved. `shiftTime` maps an open time to the open time a whole number
 * of bars away, or is null when the move is in price only (times stay exactly as
 * they were, even an anchor made on a finer timeframe).
 */
export function moveDrawing(
  drawing: Drawing,
  shiftTime: ((time: number) => number) | null,
  shiftPrice: (price: number) => number,
  step: Step,
): Drawing {
  const time = shiftTime ?? ((value: number) => value);
  return kindOf(drawing.kind).move(drawing, { time, price: shiftPrice, inTime: shiftTime !== null }, step);
}
