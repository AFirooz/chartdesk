import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import LSMA from './scripts/lsma';
import {
  createInstance,
  loadDefault,
  loadInstances,
  migrateV1,
  resolveLines,
  restore,
  saveDefault,
  saveInstances,
} from './store';

describe('restore', () => {
  it('creates an instance with the defaults', () => {
    const instance = createInstance(LSMA);
    expect(instance.type).toBe('lsma');
    expect(instance.inputs).toEqual({ length: 25, offset: 0, source: 'close' });
    expect(instance.lines.lsma).toEqual({ visible: true }); // only chosen settings are saved
    expect(instance.visible).toBe(true);
    expect(createInstance(LSMA).id).not.toBe(instance.id);
  });

  it('keeps valid saved settings', () => {
    const saved = {
      id: 'abc',
      type: 'smma',
      inputs: { length: 200, source: 'low' },
      lines: { smma: { color: '#00ff00', width: 3, style: 'dashed', visible: false } },
      visible: false,
    };
    expect(restore(saved)).toEqual(saved);
  });

  it('replaces invalid inputs with defaults and drops invalid line settings', () => {
    const instance = restore({
      type: 'smma',
      inputs: { length: 0, source: 'median' },
      lines: { smma: { color: 'green', width: 9, style: 'wavy' } },
    })!;
    expect(instance.inputs).toEqual({ length: 7, source: 'close' });
    expect(instance.lines.smma).toEqual({ visible: true });
  });

  it('caps a length above the maximum and fills lines added since the save', () => {
    const instance = restore({ type: 'ichimoku', inputs: { conversion: 99999 }, lines: {} })!;
    expect(instance.inputs.conversion).toBe(1000);
    expect(Object.keys(instance.lines)).toEqual(['tenkan', 'kijun', 'chikou', 'spanA', 'spanB']);
  });

  it('drops unknown indicator types and junk', () => {
    expect(restore({ type: 'macd' })).toBeNull();
    expect(restore(null)).toBeNull();
    expect(restore('lsma')).toBeNull();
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
    expect(instance.lines.smma).toEqual({ width: 3, visible: false });
  });

  it('uses each indicator\'s own colours, with the owner\'s choices over them', () => {
    expect(resolveLines([smma('a')]).get('a')!.smma).toEqual({
      color: '#4caf50',
      width: 2,
      style: 'solid',
      visible: true,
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

  it('a symbol without its own set shows the default, empty until one is saved', () => {
    expect(loadInstances('crypto', 'BTC/USD')).toEqual([]);
    const set = [lsma()];
    saveDefault(set);
    expect(loadInstances('crypto', 'BTC/USD')).toEqual(set);
  });

  it('a symbol\'s own set wins, even when empty', () => {
    saveDefault([lsma()]);
    const own = [lsma(), lsma()];
    saveInstances('equity', 'AAPL', own);
    saveInstances('crypto', 'BTC/USD', []);
    expect(loadInstances('equity', 'AAPL')).toEqual(own);
    expect(loadInstances('crypto', 'BTC/USD')).toEqual([]);
    expect(loadInstances('fx', 'EUR/USD')).toHaveLength(1);
  });

  it('the one set from before F3 becomes the default', () => {
    const old = [lsma()];
    localStorage.setItem('chartdesk.indicators', JSON.stringify({ version: 2, instances: old }));
    expect(loadDefault()).toEqual(old);
    expect(localStorage.getItem('chartdesk.indicators')).toBeNull();
    expect(loadInstances('crypto', 'ETH/USD')).toEqual(old);
  });
});
