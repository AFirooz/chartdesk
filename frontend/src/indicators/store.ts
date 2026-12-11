// The indicators on the chart and their settings. Each symbol keeps its own set;
// a new symbol starts with none.
//
// A line saves only the colour, width and style the owner chose (`LineChoice`);
// the rest are the indicator's defaults (`resolveLines`). Themes do not change them.
// Lines cannot be hidden one by one (owner, 2026-12-11): every line shows, and a
// line hidden before then shows again; the legend hides the whole indicator.

import {
  LINE_STYLES,
  SOURCES,
  type IndicatorDef,
  type Inputs,
  type LineChoice,
  type LineFormat,
  type LineSettings,
  type Source,
} from './common';
import type { AssetClass } from '../api/client';
import { indicatorDefault } from '../defaults';
import { load, save } from '../storage';
import { SCRIPTS } from './scripts';

export const DEFS: IndicatorDef[] = SCRIPTS;
const VERSION = 2; // 1 was a bare array with every line setting saved

/** One indicator on the chart. Several instances of the same type are allowed. */
export interface Instance {
  id: string;
  type: string;
  inputs: Inputs;
  lines: Record<string, LineChoice>;
  visible: boolean;
  /** A pane indicator's height, as a share of the price pane's; the default when absent. */
  height?: number;
}

/** Pane heights kept between these shares of the price pane. */
export const PANE_HEIGHT = { min: 0.05, max: 20 };

export function defOf(type: string): IndicatorDef | undefined {
  return DEFS.find((def) => def.type === type);
}

/** A new instance: the owner's saved default for the type (defaults.ts), else the built-in settings. */
export function createInstance(def: IndicatorDef): Instance {
  const saved = indicatorDefault(def.type);
  return restore({ type: def.type, inputs: saved?.inputs, lines: saved?.lines })!;
}

/** Build a valid instance from saved data; anything missing or invalid is dropped or defaulted. */
export function restore(raw: unknown): Instance | null {
  const saved = (raw ?? {}) as Partial<Instance>;
  const def = defOf(String(saved.type));
  if (!def) return null;

  const inputs: Inputs = {};
  for (const input of def.inputs) {
    const value = saved.inputs?.[input.key];
    if (input.kind === 'int') {
      const ok = Number.isInteger(value) && (value as number) >= input.min;
      inputs[input.key] = ok ? Math.min(value as number, input.max) : input.default;
    } else if (input.kind === 'float') {
      const ok = typeof value === 'number' && Number.isFinite(value);
      inputs[input.key] = ok ? Math.min(input.max, Math.max(input.min, value)) : input.default;
    } else {
      inputs[input.key] = SOURCES.includes(value as Source) ? (value as Source) : input.default;
    }
  }

  const lines: Record<string, LineChoice> = {};
  for (const line of def.lines) {
    const value: Partial<LineChoice> = saved.lines?.[line.key] ?? {};
    const choice: LineChoice = { visible: true, ...parseFormat(value) };
    lines[line.key] = choice;
  }

  const instance: Instance = {
    id: typeof saved.id === 'string' ? saved.id : crypto.randomUUID(),
    type: def.type,
    inputs,
    lines,
    visible: saved.visible !== false,
  };
  const height = saved.height;
  if (def.pane && typeof height === 'number' && Number.isFinite(height)) {
    instance.height = Math.min(PANE_HEIGHT.max, Math.max(PANE_HEIGHT.min, height));
  }
  return instance;
}

/** The valid colour, width and style in saved data. */
function parseFormat(raw: unknown): Partial<LineFormat> {
  const value = (raw ?? {}) as Partial<LineFormat>;
  const format: Partial<LineFormat> = {};
  if (/^#[0-9a-f]{6}$/i.test(value.color ?? '')) format.color = value.color!;
  if ([1, 2, 3, 4].includes(value.width!)) format.width = value.width!;
  if (LINE_STYLES.includes(value.style!)) format.style = value.style!;
  return format;
}

/**
 * Before themes every line saved its full settings. A value equal to the line's
 * default was never chosen, so it is dropped and follows the theme from now on.
 */
export function migrateV1(raw: unknown): Instance | null {
  const instance = restore(raw);
  if (!instance) return null;
  for (const line of defOf(instance.type)!.lines) {
    const choice = instance.lines[line.key]!;
    if (choice.color?.toLowerCase() === line.default.color.toLowerCase()) delete choice.color;
    if (choice.width === line.default.width) delete choice.width;
    if (choice.style === line.default.style) delete choice.style;
  }
  return instance;
}

/** Every line's settings as drawn: the owner's choices over the indicator's defaults. */
export function resolveLines(instances: readonly Instance[]): Map<string, Record<string, LineSettings>> {
  const out = new Map<string, Record<string, LineSettings>>();
  for (const instance of instances) {
    const lines: Record<string, LineSettings> = {};
    for (const line of defOf(instance.type)!.lines) {
      const choice = instance.lines[line.key]!;
      lines[line.key] = {
        color: choice.color ?? line.default.color,
        width: choice.width ?? line.default.width,
        style: choice.style ?? line.default.style,
        visible: choice.visible,
      };
    }
    out.set(instance.id, lines);
  }
  return out;
}

const symbolKey = (assetClass: AssetClass, symbol: string): string =>
  `chartdesk.indicators.${assetClass}.${symbol}`;

/** A saved set: `{version: 2, instances}`, or a version-1 bare array. */
export function parseSet(saved: unknown): Instance[] {
  if (Array.isArray(saved)) return saved.map(migrateV1).filter((item) => item !== null);
  const { version, instances } = (saved ?? {}) as { version?: number; instances?: unknown };
  if (version !== VERSION || !Array.isArray(instances)) return [];
  return instances.map(restore).filter((instance) => instance !== null);
}

const wrap = (instances: readonly Instance[]) => ({ version: VERSION, instances });

/** The symbol's own set; none until indicators are added to it. */
export function loadInstances(assetClass: AssetClass, symbol: string): Instance[] {
  const own = load(symbolKey(assetClass, symbol));
  return own === undefined ? [] : parseSet(own);
}

export function saveInstances(assetClass: AssetClass, symbol: string, instances: readonly Instance[]): void {
  save(symbolKey(assetClass, symbol), wrap(instances));
}
