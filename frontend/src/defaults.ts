// The owner's defaults: for each indicator type and each drawing tool, the settings
// a new one starts with, chosen with "Save as default" in its settings dialog. Kept
// in the user file (data/user.json, storage.ts), so they apply to every symbol.
//
// An indicator's default is its inputs and line choices; a drawing's is its style
// and options (extend; the volume profile's rows, value area, fills and dates), never
// its place on the chart, "show on", lock or visibility.

import { parseDrawings, type Drawing, type DrawingKind, type DrawingStyle } from './drawings/store';
import { FRVP_DEFAULTS } from './drawings/frvp';
import { startStyle } from './drawings/style';
import type { Inputs, LineChoice } from './indicators/common';
import { forget, load, save } from './storage';
import { theme } from './theme';

const INDICATORS_KEY = 'chartdesk.user.indicatorDefaults';
const DRAWINGS_KEY = 'chartdesk.user.drawingDefaults';

export interface IndicatorDefault {
  inputs: Inputs;
  lines: Record<string, LineChoice>;
}

/** A drawing's settings without its place: only the fields in DRAWING_SETTINGS. */
export type DrawingDefault = Record<string, unknown>;

const DRAWING_SETTINGS: Record<DrawingKind, string[]> = {
  line: ['style', 'extend'],
  hline: ['style', 'extend'],
  box: ['style'],
  frvp: ['rows', 'valueArea', 'clear', 'dates'],
};

function all(key: string): Record<string, unknown> {
  const saved = load(key);
  return typeof saved === 'object' && saved !== null && !Array.isArray(saved)
    ? (saved as Record<string, unknown>)
    : {};
}

function put(key: string, id: string, value: unknown): void {
  const next = all(key);
  if (value === undefined) delete next[id];
  else next[id] = value;
  if (Object.keys(next).length > 0) save(key, next);
  else forget(key);
}

// --- indicators -------------------------------------------------------------------

/** The saved default for an indicator type; checked by `restore` when used. */
export function indicatorDefault(type: string): IndicatorDefault | undefined {
  const saved = all(INDICATORS_KEY)[type];
  return typeof saved === 'object' && saved !== null ? (saved as IndicatorDefault) : undefined;
}

export function saveIndicatorDefault(type: string, value: IndicatorDefault | undefined): void {
  put(INDICATORS_KEY, type, value === undefined ? undefined : structuredClone(value));
}

// --- drawings ---------------------------------------------------------------------

export function drawingDefault(kind: DrawingKind): DrawingDefault | undefined {
  const saved = all(DRAWINGS_KEY)[kind];
  return typeof saved === 'object' && saved !== null ? (saved as DrawingDefault) : undefined;
}

/** The drawing's settings that a default keeps. */
export function drawingSettings(drawing: Drawing): DrawingDefault {
  const source = drawing as unknown as Record<string, unknown>;
  const out: DrawingDefault = {};
  for (const field of DRAWING_SETTINGS[drawing.kind]) {
    if (source[field] !== undefined) out[field] = structuredClone(source[field]);
  }
  return out;
}

export function saveDrawingDefault(kind: DrawingKind, value: DrawingDefault | undefined): void {
  put(DRAWINGS_KEY, kind, value);
}

/** The drawing with its settings cleared to the built-in ones (no style, no options). */
export function withoutSettings(drawing: Drawing): Drawing {
  const out = { ...drawing } as unknown as Record<string, unknown>;
  for (const field of DRAWING_SETTINGS[drawing.kind]) delete out[field];
  if (drawing.kind === 'frvp') Object.assign(out, FRVP_DEFAULTS);
  return out as unknown as Drawing;
}

/** The drawing with a saved default's settings in place of its own; anything malformed is dropped. */
export function withDrawingDefault(drawing: Drawing, saved: DrawingDefault): Drawing {
  const base = withoutSettings(drawing);
  const picked: DrawingDefault = {};
  for (const field of DRAWING_SETTINGS[drawing.kind]) if (field in saved) picked[field] = saved[field];
  return parseDrawings([{ ...base, ...picked }])[0] ?? base;
}

/**
 * A new drawing: the saved default for its tool, else the theme's colour with the
 * width and line style last chosen for the tool (`last`).
 */
export function startDrawing(drawing: Drawing, last?: DrawingStyle): Drawing {
  const saved = drawingDefault(drawing.kind);
  return saved ? withDrawingDefault(drawing, saved) : startStyle(drawing, last, theme().drawing);
}

/** "Reset" in the settings: the saved default, else the built-in settings in the theme's colour. */
export function resetDrawing(drawing: Drawing): Drawing {
  const saved = drawingDefault(drawing.kind);
  return saved ? withDrawingDefault(drawing, saved) : startStyle(withoutSettings(drawing), undefined, theme().drawing);
}
