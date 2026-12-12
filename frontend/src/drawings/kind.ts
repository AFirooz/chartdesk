// What makes one kind of drawing. Everything that differs from kind to kind lives
// with the kind (line.ts, hline.ts, box.ts, frvp.ts) and is listed once in kinds.ts;
// the layer, the store and the menus ask the kind instead of checking which one it is.

import type { AssetClass, Bar, Session, Timeframe } from '../api/client';
import type { Step } from '../chart/step';
import type { Tool } from './geometry';
import type { Anchor, Drawing } from './types';

/** The chart a drawing is on. */
export interface DrawingContext {
  assetClass: AssetClass;
  symbol: string;
  bars: Bar[];
  step: Step; // moves by the chart's bars
  timeframe: Timeframe;
  session: Session; // the volume profile counts the same trading hours as the bars
  precision: number;
}

/** What a tool may ask of the layer that runs it. */
export interface ToolHost {
  /** Undefined before the first bars arrive. */
  context(): DrawingContext | undefined;
  redraw(): void;
}

/** A whole drawing moved: every time by the same number of bars, every price by the same change. */
export interface Shift {
  time(time: number): number;
  price(price: number): number;
  /** False for a move in price only: `time` then gives every time back exactly as it was. */
  inTime: boolean;
}

export const shiftAnchor = (anchor: Anchor, shift: Shift): Anchor => ({
  time: shift.time(anchor.time),
  price: shift.price(anchor.price),
});

export interface Kind<D extends Drawing> {
  /** As the settings dialog and the drawing list call it. */
  name: string;
  /** The fields that are settings, kept by "Save as default"; the rest is its place on the chart. */
  settings: readonly (keyof D & string)[];
  /** Required settings as built in, for a reset. */
  builtIn?: Partial<D>;
  /** The optional fields of its own. Saved ones are dropped unless `options` keeps them. */
  optional: readonly (keyof D & string)[];
  /** Saved data: are the required fields there and sane? */
  wellFormed(item: D): boolean;
  /** Saved data: the optional fields worth keeping, each checked. */
  options(item: D): Partial<D>;
  /** The drawing moved whole (move.ts). */
  move(drawing: D, shift: Shift, step: Step): D;
  /** Bars a whole move may go, out of the `shift` bars the mouse asked for. Default: all of them. */
  limitShift?(drawing: D, bars: Bar[], step: Step, shift: number): number;
  /** After the owner changed its settings: what it now needs filled in. `middle`: the time at mid-screen. */
  edited?(drawing: D, middle: () => number): D;
  /** Short detail for lists. */
  describe?(drawing: D, precision: number): string;
  /** A price to label on the price axis, in the drawing's colour. */
  priceLabel?(drawing: D): number;
  /** Times to label on the time axis. */
  timeLabels?(drawing: D, step: Step): number[];
  /** How it is placed with the mouse, drawn and hit. */
  tool(host: ToolHost): Tool<D>;
}
