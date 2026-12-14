import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { lsma as LSMA } from './scripts/moving-averages';
import {
  createInstance,
  loadInstances,
  migrateV1,
  resolveLines,
  restore,
  saveInstances,
  warmupOf,
} from './store';

describe('restore', () => {
  it('creates an instance with the defaults', () => {
    const instance = createInstance(LSMA);
    expect(instance.type).toBe('lsma');
    expect(instance.inputs).toEqual({ length: 25, source: 'close' });
    expect(instance.lines.lsma).toEqual({}); // only chosen settings are saved
    expect(instance.visible).toBe(true);
    expect(createInstance(LSMA).id).not.toBe(instance.id);
  });

  it('keeps valid saved settings', () => {
    const saved = {
      id: 'abc',
      type: 'smma',
      inputs: { length: 200, source: 'low' },
      lines: { smma: { color: '#00ff00', width: 3, style: 'dashed' } },
      visible: false,
    };
    expect(restore(saved)).toEqual(saved);
  });

  it('drops the show switch lines once had, so a line hidden then shows again', () => {
    const instance = restore({ type: 'smma', lines: { smma: { visible: false, width: 3 } } })!;
    expect(instance.lines.smma).toEqual({ width: 3 });
    expect(resolveLines([instance]).get(instance.id)!.smma).toEqual({ color: '#4caf50', width: 3, style: 'solid' });
  });

  it('replaces invalid inputs with defaults and drops invalid line settings', () => {
    const instance = restore({
      type: 'smma',
      inputs: { length: 0, source: 'median' },
      lines: { smma: { color: 'green', width: 9, style: 'wavy' } },
    })!;
    expect(instance.inputs).toEqual({ length: 7, source: 'close' });
    expect(instance.lines.smma).toEqual({});
  });

  it('caps a length above the maximum and fills lines added since the save', () => {
    const instance = restore({ type: 'ichimoku', inputs: { conversion: 99999 }, lines: {} })!;
    expect(instance.inputs.conversion).toBe(1000);
    expect(Object.keys(instance.lines)).toEqual(['tenkan', 'kijun', 'spanA', 'spanB']);
  });

  it('drops unknown indicator types and junk', () => {
    expect(restore({ type: 'no-such-indicator' })).toBeNull();
    expect(restore(null)).toBeNull();
    expect(restore('lsma')).toBeNull();
  });
});

describe('warm-up', () => {
  it('is the most bars any of the indicators needs, and none without indicators', () => {
    const dema = (length: number) => restore({ type: 'dema', inputs: { length } })!;
    expect(warmupOf([])).toBe(0);
    expect(warmupOf([createInstance(LSMA)])).toBe(25); // its length
    expect(warmupOf([dema(20), dema(100), createInstance(LSMA)])).toBe(600);
  });
});

describe('pane height', () => {
  it('is kept for a pane indicator, within limits, and dropped elsewhere', () => {
    expect(restore({ type: 'rsi', height: 0.5 })!.height).toBe(0.5);
    expect(restore({ type: 'rsi', height: 999 })!.height).toBe(20);
    expect(restore({ type: 'rsi', height: 0 })!.height).toBe(0.05);
    expect(restore({ type: 'rsi', height: 'tall' })!.height).toBeUndefined();
    expect(restore({ type: 'rsi' })!).not.toHaveProperty('height');
    expect(restore({ type: 'smma', height: 0.5 })!).not.toHaveProperty('height');
  });
});

describe('line looks', () => {
  const smma = (id: string, lines = {}) => restore({ id, type: 'smma', lines })!;

  it('a save from before themes keeps only what differs from the defaults', () => {
    const instance = migrateV1({
      id: 'a',
      type: 'smma',
      lines: { smma: { color: '#4CAF50', width: 3, style: 'solid', visible: false } },
    })!;
    expect(instance.lines.smma).toEqual({ width: 3 });
  });

  it('uses each indicator\'s own colours, with the owner\'s choices over them', () => {
    expect(resolveLines([smma('a')]).get('a')!.smma).toEqual({
      color: '#4caf50',
      width: 2,
      style: 'solid',
    });
    const red = smma('a', { smma: { color: '#ff0000' } });
    expect(resolveLines([red]).get('a')!.smma).toMatchObject({ color: '#ff0000', width: 2 });
  });
});

describe('sets per symbol', () => {
  beforeEach(() => {
    const data = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => data.get(key) ?? null,
      setItem: (key: string, value: string) => data.set(key, value),
      removeItem: (key: string) => data.delete(key),
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  const lsma = () => createInstance(LSMA);

  it('each symbol has its own set; a symbol without one has none', () => {
    const own = [lsma(), lsma()];
    const aapl = { assetClass: 'equity', symbol: 'AAPL' } as const;
    const bitcoin = { assetClass: 'crypto', symbol: 'BTC/USD' } as const;
    saveInstances(aapl, own);
    saveInstances(bitcoin, []);
    expect(loadInstances(aapl)).toEqual(own);
    expect(loadInstances(bitcoin)).toEqual([]);
    expect(loadInstances({ assetClass: 'fx', symbol: 'EUR/USD' })).toEqual([]);
  });
});
