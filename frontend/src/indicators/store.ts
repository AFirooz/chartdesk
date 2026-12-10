// The indicators on the chart and their settings, saved in localStorage.
// Settings are global, not per symbol: the same indicators follow you across charts.
//
// A line saves only the colour, width and style the owner chose, per theme
// (`LineChoice`); the rest are the indicator's defaults (`resolveLines`).

import { BASE_THEME, THEME_NAMES, type ThemeName } from '../theme';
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
import { ICHIMOKU } from './ichimoku';
import { LSMA } from './lsma';
import { SMMA } from './smma';

export const DEFS: IndicatorDef[] = [LSMA, SMMA, ICHIMOKU];
const STORAGE_KEY = 'chartdesk.indicators';
const VERSION = 2; // 1 was a bare array with every line setting saved

/** One indicator on the chart. Several instances of the same type are allowed. */
export interface Instance {
  id: string;
  type: string;
  inputs: Inputs;
  lines: Record<string, LineChoice>;
  visible: boolean;
}

export function defOf(type: string): IndicatorDef | undefined {
  return DEFS.find((def) => def.type === type);
}

export function createInstance(def: IndicatorDef): Instance {
  return restore({ type: def.type })!;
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
    } else {
      inputs[input.key] = SOURCES.includes(value as Source) ? (value as Source) : input.default;
    }
  }

  const lines: Record<string, LineChoice> = {};
  for (const line of def.lines) {
    const value: Partial<LineChoice> = saved.lines?.[line.key] ?? {};
    const choice: LineChoice = {
      visible: typeof value.visible === 'boolean' ? value.visible : line.default.visible,
      ...parseFormat(value),
    };
    const themes: Partial<Record<ThemeName, Partial<LineFormat>>> = {};
    for (const name of THEME_NAMES) {
      const own = name === BASE_THEME ? {} : parseFormat(value.themes?.[name]);
      if (Object.keys(own).length > 0) themes[name] = own;
    }
    if (Object.keys(themes).length > 0) choice.themes = themes;
    lines[line.key] = choice;
  }

  return {
    id: typeof saved.id === 'string' ? saved.id : crypto.randomUUID(),
    type: def.type,
    inputs,
    lines,
    visible: saved.visible !== false,
  };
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

/** The line with some format fields chosen in a theme. */
export function withFormat(
  choice: LineChoice,
  patch: Partial<LineFormat>,
  name: ThemeName,
): LineChoice {
  if (name === BASE_THEME) return { ...choice, ...patch };
  const themes = { ...choice.themes, [name]: { ...choice.themes?.[name], ...patch } };
  return { ...choice, themes };
}

/** The line with the choices made in this theme cleared. */
export function clearFormat(choice: LineChoice, name: ThemeName): LineChoice {
  const { visible, themes } = choice;
  if (name === BASE_THEME) return themes ? { visible, themes } : { visible };
  const rest = { ...choice };
  const others = { ...themes };
  delete others[name];
  delete rest.themes;
  return Object.keys(others).length > 0 ? { ...rest, themes: others } : rest;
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

/**
 * Every line's settings as drawn in a theme: that theme's own choices, then the
 * choices made in Dark, then the indicator's defaults.
 */
export function resolveLines(
  instances: readonly Instance[],
  name: ThemeName,
): Map<string, Record<string, LineSettings>> {
  const out = new Map<string, Record<string, LineSettings>>();
  for (const instance of instances) {
    const lines: Record<string, LineSettings> = {};
    for (const line of defOf(instance.type)!.lines) {
      const choice = instance.lines[line.key]!;
      const own = name === BASE_THEME ? {} : (choice.themes?.[name] ?? {});
      lines[line.key] = {
        color: own.color ?? choice.color ?? line.default.color,
        width: own.width ?? choice.width ?? line.default.width,
        style: own.style ?? choice.style ?? line.default.style,
        visible: choice.visible,
      };
    }
    out.set(instance.id, lines);
  }
  return out;
}

export function loadInstances(): Instance[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]');
    if (Array.isArray(saved)) return saved.map(migrateV1).filter((item) => item !== null);
    const { version, instances } = saved as { version?: number; instances?: unknown };
    if (version !== VERSION || !Array.isArray(instances)) return [];
    return instances.map(restore).filter((instance) => instance !== null);
  } catch {
    return [];
  }
}

export function saveInstances(instances: Instance[]): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify({ version: VERSION, instances }));
}
