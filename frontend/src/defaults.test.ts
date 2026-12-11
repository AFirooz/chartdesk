import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  drawingDefault,
  drawingSettings,
  resetDrawing,
  saveDrawingDefault,
  saveIndicatorDefault,
  startDrawing,
  withDrawingDefault,
} from './defaults';
import type { Drawing } from './drawings/store';
import { createInstance } from './indicators/store';
import { SCRIPTS } from './indicators/scripts';
import { load } from './storage';

const rsi = SCRIPTS.find((def) => def.type === 'rsi')!;
const line: Drawing = {
  id: 'a',
  kind: 'line',
  a: { time: 1, price: 2 },
  b: { time: 3, price: 4 },
  style: { color: '#ff0000', width: 3, line: 'dashed' },
  extend: 'right',
  locked: true,
  showOn: 'log',
};

describe('defaults', () => {
  beforeEach(() => {
    const data = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => data.get(key) ?? null,
      setItem: (key: string, value: string) => data.set(key, value),
      removeItem: (key: string) => data.delete(key),
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('starts a new indicator from its saved default, and the built-in one after forgetting it', () => {
    saveIndicatorDefault('rsi', { inputs: { length: 9, source: 'hl2' }, lines: { rsi: { visible: true, color: '#00ff00' } } });
    const instance = createInstance(rsi);
    expect(instance.inputs).toEqual({ length: 9, source: 'hl2' });
    expect(instance.lines.rsi).toEqual({ visible: true, color: '#00ff00' });
    expect(load('chartdesk.user.indicatorDefaults')).toHaveProperty('rsi'); // in the user file's keys

    saveIndicatorDefault('rsi', undefined);
    expect(createInstance(rsi).inputs).toEqual({ length: 14, source: 'close' });
    expect(load('chartdesk.user.indicatorDefaults')).toBeUndefined();
  });

  it('a bad saved default falls back to the built-in values', () => {
    saveIndicatorDefault('rsi', { inputs: { length: -3, source: 'nope' } as never, lines: {} });
    expect(createInstance(rsi).inputs).toEqual({ length: 14, source: 'close' });
  });

  it('a drawing default keeps its style and options, never its place, lock or "show on"', () => {
    expect(drawingSettings(line)).toEqual({ style: line.style, extend: 'right' });
    saveDrawingDefault('line', drawingSettings(line));
    const fresh: Drawing = { id: 'b', kind: 'line', a: { time: 10, price: 20 }, b: { time: 30, price: 40 } };
    expect(startDrawing(fresh)).toEqual({ ...fresh, style: line.style, extend: 'right' });
    expect(drawingDefault('box')).toBeUndefined();
  });

  it('reset uses the saved default, else the built-in settings', () => {
    const profile: Drawing = { id: 'p', kind: 'frvp', start: 1, end: 9, rows: 50, valueArea: 0.5, dates: true };
    expect(resetDrawing(profile)).toEqual({ id: 'p', kind: 'frvp', start: 1, end: 9, rows: 32, valueArea: 0.7 });
    saveDrawingDefault('frvp', { rows: 64, clear: ['box'] });
    expect(resetDrawing(profile)).toEqual({ id: 'p', kind: 'frvp', start: 1, end: 9, rows: 64, valueArea: 0.7, clear: ['box'] });
  });

  it('drops malformed saved settings', () => {
    expect(withDrawingDefault(line, { style: { color: 'red', width: 9 }, extend: 'sideways' })).toEqual({
      id: 'a',
      kind: 'line',
      a: line.a,
      b: line.b,
      locked: true,
      showOn: 'log',
    });
  });
});
