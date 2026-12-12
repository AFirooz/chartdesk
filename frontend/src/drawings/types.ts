// What a drawing is. Anchors are data coordinates (time, price), never pixels, so
// drawings survive zoom, scroll, timeframe changes and the log toggle.
//
// Optional fields are stored only when the owner set them; a missing field means
// the default.

import type { LineStyleName, LineWidth } from '../indicators/common';

export { LINE_WIDTHS, type LineWidth } from '../indicators/common';

export interface Anchor {
  time: number; // UTC epoch seconds
  price: number;
}

export interface DrawingStyle {
  color?: string; // #rrggbb
  width?: LineWidth;
  line?: LineStyleName;
  fill?: string; // boxes: #rrggbb; missing = the line colour
  fillOpacity?: number; // boxes: 0 to 1
}

/** Volume profile fills that can be made fully transparent (PLAN.md F8). */
export const PROFILE_FILLS = ['box', 'outside', 'valueArea'] as const;
export type ProfileFill = (typeof PROFILE_FILLS)[number];

/** Trend lines: past which end the line continues. Horizontal lines: 'right' is a ray. */
export const EXTENDS = ['none', 'left', 'right', 'both'] as const;
export type Extend = (typeof EXTENDS)[number];

/** Which price scale a drawing shows on; missing = both. */
export const SHOW_ON = ['both', 'log', 'linear'] as const;
export type ShowOn = (typeof SHOW_ON)[number];

interface Common {
  id: string;
  style?: DrawingStyle;
  hidden?: boolean;
  locked?: boolean;
  showOn?: Exclude<ShowOn, 'both'>;
}

/** Whether the drawing shows on the current scale (its "show on" setting, not `hidden`). */
export function shownOnScale(drawing: Drawing, log: boolean): boolean {
  return drawing.showOn === undefined || drawing.showOn === (log ? 'log' : 'linear');
}

export type Drawing =
  | (Common & { kind: 'line'; a: Anchor; b: Anchor; extend?: Extend })
  // `time` is where it was placed; a ray (extend 'right') starts there.
  | (Common & { kind: 'hline'; price: number; time?: number; extend?: 'both' | 'right' })
  | (Common & { kind: 'box'; a: Anchor; b: Anchor })
  // Fixed range volume profile: start <= time < end; valueArea is a share (0.7 = 70%).
  // Only the range and options are saved; the profile is recomputed on load.
  // `dates`: label the first and last bar on the time axis (off by default).
  | (Common & {
      kind: 'frvp';
      start: number;
      end: number;
      rows: number;
      valueArea: number;
      dates?: true;
      /** Fills drawn fully transparent; the edges, levels and POC stay. */
      clear?: ProfileFill[];
    });

export type DrawingKind = Drawing['kind'];
export type Frvp = Extract<Drawing, { kind: 'frvp' }>;

export const isAnchor = (value: unknown): value is Anchor =>
  typeof value === 'object' &&
  value !== null &&
  Number.isFinite((value as Anchor).time) &&
  Number.isFinite((value as Anchor).price);
