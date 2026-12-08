// The indicators on the chart and their settings, saved in localStorage.
// Settings are global, not per symbol: the same indicators follow you across charts.

import {
  LINE_STYLES,
  SOURCES,
  type IndicatorDef,
  type Inputs,
  type LineSettings,
  type Source,
} from './common';
import { ICHIMOKU } from './ichimoku';
import { LSMA } from './lsma';
import { SMMA } from './smma';

export const DEFS: IndicatorDef[] = [LSMA, SMMA, ICHIMOKU];
const STORAGE_KEY = 'chartdesk.indicators';

/** One indicator on the chart. Several instances of the same type are allowed. */
export interface Instance {
  id: string;
  type: string;
  inputs: Inputs;
  lines: Record<string, LineSettings>;
  visible: boolean;
}

export function defOf(type: string): IndicatorDef | undefined {
  return DEFS.find((def) => def.type === type);
}

export function createInstance(def: IndicatorDef): Instance {
  return restore({ type: def.type })!;
}

/** Build a valid instance from saved data; anything missing or invalid gets its default. */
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

  const lines: Record<string, LineSettings> = {};
  for (const line of def.lines) {
    const value: Partial<LineSettings> = saved.lines?.[line.key] ?? {};
    lines[line.key] = {
      color: /^#[0-9a-f]{6}$/i.test(value.color ?? '') ? value.color! : line.default.color,
      width: [1, 2, 3, 4].includes(value.width!) ? value.width! : line.default.width,
      style: LINE_STYLES.includes(value.style!) ? value.style! : line.default.style,
      visible: typeof value.visible === 'boolean' ? value.visible : line.default.visible,
    };
  }

  return {
    id: typeof saved.id === 'string' ? saved.id : crypto.randomUUID(),
    type: def.type,
    inputs,
    lines,
    visible: saved.visible !== false,
  };
}

export function loadInstances(): Instance[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]');
    if (!Array.isArray(saved)) return [];
    return saved.map(restore).filter((instance) => instance !== null);
  } catch {
    return [];
  }
}

export function saveInstances(instances: Instance[]): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(instances));
}
