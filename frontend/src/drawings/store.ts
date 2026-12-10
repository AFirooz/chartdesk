// Drawing data and its persistence. Anchors are data coordinates (time, price),
// never pixels, so drawings survive zoom, scroll, timeframe changes and the log toggle.
//
// Optional fields are stored only when the owner set them; a missing field means
// the default. `style` is what was chosen in the base theme (Dark) and shows in
// every theme; `themeStyles` holds another theme's own choices over it.

import type { AssetClass } from '../api/client';
import { LINE_STYLES, type LineStyleName } from '../indicators/common';
import { BASE_THEME, THEME_NAMES, type ThemeName } from '../theme';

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

/**
 * Which price space a drawing is straight in. 'chart' (the default) follows the
 * chart's scale, as TradingView does; 'log' and 'linear' keep it straight in that
 * space, so it is drawn as a curve when the chart is in the other one.
 */
export const SCALE_LINKS = ['chart', 'log', 'linear'] as const;
export type ScaleLink = (typeof SCALE_LINKS)[number];

/** Trend lines: past which end the line continues. Horizontal lines: 'right' is a ray. */
export const EXTENDS = ['none', 'left', 'right', 'both'] as const;
export type Extend = (typeof EXTENDS)[number];

interface Common {
  id: string;
  style?: DrawingStyle;
  /** Choices made in a theme other than the base one; they win in that theme only. */
  themeStyles?: Partial<Record<ThemeName, DrawingStyle>>;
  hidden?: boolean;
  locked?: boolean;
  scale?: ScaleLink;
}

export type Drawing =
  | (Common & { kind: 'line'; a: Anchor; b: Anchor; extend?: Extend })
  // `time` is where it was placed; a ray (extend 'right') starts there.
  | (Common & { kind: 'hline'; price: number; time?: number; extend?: 'both' | 'right' })
  | (Common & { kind: 'box'; a: Anchor; b: Anchor })
  // Fixed range volume profile: start <= time < end; valueArea is a share (0.7 = 70%).
  // Only the range and options are saved; the profile is recomputed on load.
  | (Common & { kind: 'frvp'; start: number; end: number; rows: number; valueArea: number });

export type DrawingKind = Drawing['kind'];

function key(assetClass: AssetClass, symbol: string): string {
  return `chartdesk.drawings.${assetClass}.${symbol}`;
}
const LAST_STYLES_KEY = 'chartdesk.drawingStyles';
const ALL_HIDDEN_KEY = 'chartdesk.drawingsHidden';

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
  const { style, themeStyles, hidden, locked, scale, ...rest } = item;
  const out: Record<string, unknown> = { ...rest };
  delete out.extend;
  delete out.time;
  const parsed = parseStyle(style);
  if (parsed) out.style = parsed;
  const own: Partial<Record<ThemeName, DrawingStyle>> = {};
  for (const name of THEME_NAMES) {
    const value = name === BASE_THEME ? undefined : parseStyle(themeStyles?.[name]);
    if (value) own[name] = value;
  }
  if (Object.keys(own).length > 0) out.themeStyles = own;
  if (hidden === true) out.hidden = true;
  if (locked === true) out.locked = true;
  if (SCALE_LINKS.includes(scale as ScaleLink) && scale !== 'chart') out.scale = scale;
  if (item.kind === 'line' && EXTENDS.includes(item.extend as Extend) && item.extend !== 'none') {
    out.extend = item.extend;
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
  try {
    return parseDrawings(JSON.parse(localStorage.getItem(key(assetClass, symbol)) ?? '[]'));
  } catch {
    return [];
  }
}

export function saveDrawings(assetClass: AssetClass, symbol: string, drawings: Drawing[]): void {
  if (drawings.length === 0) localStorage.removeItem(key(assetClass, symbol));
  else localStorage.setItem(key(assetClass, symbol), JSON.stringify(drawings));
}

const lastStylesKey = (name: ThemeName): string =>
  name === BASE_THEME ? LAST_STYLES_KEY : `${LAST_STYLES_KEY}.${name}`;

/** The style last chosen for each tool in a theme; new drawings start with it. */
export function loadLastStyles(name: ThemeName): Partial<Record<DrawingKind, DrawingStyle>> {
  try {
    const raw = JSON.parse(localStorage.getItem(lastStylesKey(name)) ?? '{}') as Record<string, unknown>;
    const out: Partial<Record<DrawingKind, DrawingStyle>> = {};
    for (const kind of ['line', 'hline', 'box'] as const) {
      const style = parseStyle(raw[kind]);
      if (style) out[kind] = style;
    }
    return out;
  } catch {
    return {};
  }
}

export function saveLastStyle(
  name: ThemeName,
  kind: DrawingKind,
  style: DrawingStyle | undefined,
): void {
  const all = loadLastStyles(name);
  if (style && Object.keys(style).length > 0) all[kind] = style;
  else delete all[kind];
  localStorage.setItem(lastStylesKey(name), JSON.stringify(all));
}

/** "Hide all": one switch for every symbol, separate from each drawing's own `hidden`. */
export function loadAllHidden(): boolean {
  try {
    return localStorage.getItem(ALL_HIDDEN_KEY) === '1';
  } catch {
    return false;
  }
}

export function saveAllHidden(on: boolean): void {
  if (on) localStorage.setItem(ALL_HIDDEN_KEY, '1');
  else localStorage.removeItem(ALL_HIDDEN_KEY);
}
