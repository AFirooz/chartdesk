// Drawing data and its persistence. Anchors are data coordinates (time, price),
// never pixels, so drawings survive zoom, scroll, timeframe changes and the log toggle.
//
// Optional fields are stored only when the owner set them; a missing field means
// the default.

import type { AssetClass } from '../api/client';
import { LINE_STYLES, type LineStyleName } from '../indicators/common';
import { forget, load, save } from '../storage';

export interface Anchor {
  time: number; // UTC epoch seconds
  price: number;
}

export const LINE_WIDTHS = [1, 2, 3, 4] as const;
export type LineWidth = (typeof LINE_WIDTHS)[number];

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

function key(assetClass: AssetClass, symbol: string): string {
  return `chartdesk.drawings.${assetClass}.${symbol}`;
}
const LAST_STYLES_KEY = 'chartdesk.drawingStyles';

const isAnchor = (value: unknown): value is Anchor =>
  typeof value === 'object' &&
  value !== null &&
  Number.isFinite((value as Anchor).time) &&
  Number.isFinite((value as Anchor).price);

const isColor = (value: unknown): value is string =>
  typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value);

function isWellFormed(item: Drawing): boolean {
  if (typeof item?.id !== 'string') return false;
  if (item.kind === 'hline') return Number.isFinite(item.price);
  if (item.kind === 'line' || item.kind === 'box') return isAnchor(item.a) && isAnchor(item.b);
  if (item.kind === 'frvp') {
    return (
      Number.isFinite(item.start) &&
      Number.isFinite(item.end) &&
      item.end > item.start &&
      Number.isInteger(item.rows) &&
      item.rows >= 1 &&
      item.valueArea > 0 &&
      item.valueArea <= 1
    );
  }
  return false;
}

/** The style with anything unknown or malformed dropped; undefined when nothing is left. */
export function parseStyle(raw: unknown): DrawingStyle | undefined {
  if (typeof raw !== 'object' || raw === null) return undefined;
  const value = raw as Record<string, unknown>;
  const style: DrawingStyle = {};
  if (isColor(value.color)) style.color = value.color;
  if (LINE_WIDTHS.includes(value.width as LineWidth)) style.width = value.width as LineWidth;
  if (LINE_STYLES.includes(value.line as LineStyleName)) style.line = value.line as LineStyleName;
  if (isColor(value.fill)) style.fill = value.fill;
  const opacity = value.fillOpacity;
  if (typeof opacity === 'number' && opacity >= 0 && opacity <= 1) style.fillOpacity = opacity;
  return Object.keys(style).length > 0 ? style : undefined;
}

/** A well-formed drawing with its optional fields checked: a bad value falls back to the default. */
function clean(item: Drawing): Drawing {
  const { style, hidden, locked, showOn, ...rest } = item;
  const out: Record<string, unknown> = { ...rest };
  delete out.scale; // the scale link, removed (owner, 2026-12-10): all follow the chart
  delete out.extend;
  delete out.time;
  delete out.dates;
  delete out.clear;
  const parsed = parseStyle(style);
  if (parsed) out.style = parsed;
  if (hidden === true) out.hidden = true;
  if (locked === true) out.locked = true;
  if (showOn === 'log' || showOn === 'linear') out.showOn = showOn;
  if (item.kind === 'line' && EXTENDS.includes(item.extend as Extend) && item.extend !== 'none') {
    out.extend = item.extend;
  }
  if (item.kind === 'frvp' && item.dates === true) out.dates = true;
  if (item.kind === 'frvp' && Array.isArray(item.clear)) {
    const clear = PROFILE_FILLS.filter((fill) => item.clear!.includes(fill));
    if (clear.length > 0) out.clear = clear;
  }
  if (item.kind === 'hline') {
    if (Number.isFinite(item.time)) out.time = item.time;
    if (item.extend === 'right' && Number.isFinite(item.time)) out.extend = 'right';
  }
  return out as unknown as Drawing;
}

/** Keep only well-formed drawings; saved data may be from an older version. */
export function parseDrawings(raw: unknown): Drawing[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter(isWellFormed).map(clean);
}

export function loadDrawings(assetClass: AssetClass, symbol: string): Drawing[] {
  return parseDrawings(load(key(assetClass, symbol)));
}

export function saveDrawings(assetClass: AssetClass, symbol: string, drawings: Drawing[]): void {
  if (drawings.length === 0) forget(key(assetClass, symbol));
  else save(key(assetClass, symbol), drawings);
}

/** The width, line style and fill opacity last chosen for each tool; new drawings start with them. */
export function loadLastStyles(): Partial<Record<DrawingKind, DrawingStyle>> {
  const raw = (load(LAST_STYLES_KEY) ?? {}) as Record<string, unknown>;
  const out: Partial<Record<DrawingKind, DrawingStyle>> = {};
  for (const kind of ['line', 'hline', 'box'] as const) {
    const style = parseStyle(raw[kind]);
    if (style) out[kind] = style;
  }
  return out;
}

export function saveLastStyle(kind: DrawingKind, style: DrawingStyle | undefined): void {
  const all = loadLastStyles();
  const { color: _color, fill: _fill, ...kept } = style ?? {}; // colours come from the theme
  if (Object.keys(kept).length > 0) all[kind] = kept;
  else delete all[kind];
  save(LAST_STYLES_KEY, all);
}

const allHiddenKey = (assetClass: AssetClass, symbol: string): string =>
  `chartdesk.drawingsHidden.${assetClass}.${symbol}`;

/** "Hide all" for one symbol, separate from each drawing's own `hidden`. */
export function loadAllHidden(assetClass: AssetClass, symbol: string): boolean {
  return load(allHiddenKey(assetClass, symbol)) === 1;
}

export function saveAllHidden(assetClass: AssetClass, symbol: string, on: boolean): void {
  if (on) save(allHiddenKey(assetClass, symbol), 1);
  else forget(allHiddenKey(assetClass, symbol));
}
