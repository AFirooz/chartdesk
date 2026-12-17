// Saving and loading drawings: per symbol, checked on the way in, because saved
// data may come from an older version. What is specific to one kind of drawing
// (its required and optional fields) is that kind's own (kinds.ts).

import type { AssetClass } from '../api/client';
import { LINE_STYLES, type LineStyleName } from '../indicators/common';
import { forget, load, save } from '../storage';
import { DRAWING_KINDS, KINDS, kindOf } from './kinds';
import { LOOKS } from './style';
import { LINE_WIDTHS, type Drawing, type DrawingKind, type DrawingStyle, type LineWidth } from './types';

export * from './types';

function key(assetClass: AssetClass, symbol: string): string {
  return `monkcharts.drawings.${assetClass}.${symbol}`;
}
const LAST_STYLES_KEY = 'monkcharts.drawingStyles';

const isColor = (value: unknown): value is string =>
  typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value);

function isWellFormed(item: Drawing): boolean {
  return typeof item?.id === 'string' && Object.hasOwn(KINDS, item.kind) && kindOf(item.kind).wellFormed(item);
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

// Never kept as saved: 'scale' (the scale link, removed by the owner on 2026-12-10: all
// follow the chart), and every kind's optional fields, which `options` checks and puts back.
const DROPPED = new Set(['scale', ...Object.values(KINDS).flatMap((kind) => kind.optional)]);

/** A well-formed drawing with its optional fields checked: a bad value falls back to the default. */
function clean(item: Drawing): Drawing {
  const { style, hidden, locked, showOn, ...rest } = item;
  const out: Record<string, unknown> = Object.fromEntries(
    Object.entries(rest).filter(([field]) => !DROPPED.has(field)),
  );
  const parsed = parseStyle(style);
  if (parsed) out.style = parsed;
  if (hidden === true) out.hidden = true;
  if (locked === true) out.locked = true;
  if (showOn === 'log' || showOn === 'linear') out.showOn = showOn;
  Object.assign(out, kindOf(item.kind).options(item));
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
  for (const kind of DRAWING_KINDS) {
    if (LOOKS[kind].look === 'own') continue; // keeps its own colours: no style to remember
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
  `monkcharts.drawingsHidden.${assetClass}.${symbol}`;

/** "Hide all" for one symbol, separate from each drawing's own `hidden`. */
export function loadAllHidden(assetClass: AssetClass, symbol: string): boolean {
  return load(allHiddenKey(assetClass, symbol)) === 1;
}

export function saveAllHidden(assetClass: AssetClass, symbol: string, on: boolean): void {
  if (on) save(allHiddenKey(assetClass, symbol), 1);
  else forget(allHiddenKey(assetClass, symbol));
}
