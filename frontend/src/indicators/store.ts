// The indicators on the chart and their settings, saved in localStorage.
// Settings are global, not per symbol: the same indicators follow you across charts.
//
// A line saves only the colour, width and style the owner chose; the rest follow
// the theme (`resolveLines`).

import type { Theme } from '../theme';
import {
  LINE_STYLES,
  SOURCES,
  type IndicatorDef,
  type Inputs,
  type LineChoice,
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
    const value: Partial<LineSettings> = saved.lines?.[line.key] ?? {};
    const choice: LineChoice = {
      visible: typeof value.visible === 'boolean' ? value.visible : line.default.visible,
    };
    if (/^#[0-9a-f]{6}$/i.test(value.color ?? '')) choice.color = value.color!;
    if ([1, 2, 3, 4].includes(value.width!)) choice.width = value.width!;
    if (LINE_STYLES.includes(value.style!)) choice.style = value.style!;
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
 * Every line's settings with the theme's defaults filled in. In Mono each line
 * gets the next format in order across all instances, so they look different.
 */
export function resolveLines(
  instances: readonly Instance[],
  theme: Theme,
): Map<string, Record<string, LineSettings>> {
  const out = new Map<string, Record<string, LineSettings>>();
  let index = 0;
  for (const instance of instances) {
    const lines: Record<string, LineSettings> = {};
    for (const line of defOf(instance.type)!.lines) {
      const fallback = theme.indicatorLine(index++, line.default);
      const choice = instance.lines[line.key]!;
      lines[line.key] = {
        color: choice.color ?? fallback.color,
        width: choice.width ?? fallback.width,
        style: choice.style ?? fallback.style,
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
