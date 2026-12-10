import { describe, expect, it } from 'vitest';
import { LSMA } from './lsma';
import { DARK, MONO } from '../theme';
import { createInstance, migrateV1, resolveLines, restore } from './store';

describe('restore', () => {
  it('creates an instance with the defaults', () => {
    const instance = createInstance(LSMA);
    expect(instance.type).toBe('lsma');
    expect(instance.inputs).toEqual({ length: 25, offset: 0, source: 'close' });
    expect(instance.lines.lsma).toEqual({ visible: true }); // the look follows the theme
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

describe('line looks and themes', () => {
  const smma = (id: string, lines = {}) => restore({ id, type: 'smma', lines })!;

  it('a save from before themes keeps only what differs from the defaults', () => {
    const instance = migrateV1({
      id: 'a',
      type: 'smma',
      lines: { smma: { color: '#4CAF50', width: 3, style: 'solid', visible: false } },
    })!;
    expect(instance.lines.smma).toEqual({ width: 3, visible: false });
  });

  it('Dark uses each indicator\'s own colours', () => {
    const lines = resolveLines([smma('a')], DARK).get('a')!;
    expect(lines.smma).toEqual({ color: '#4caf50', width: 2, style: 'solid', visible: true });
  });

  it('Mono tells lines apart by format, in the order added, across indicators', () => {
    const ichimoku = restore({ id: 'b', type: 'ichimoku' })!;
    const all = resolveLines([smma('a'), ichimoku], MONO);
    const looks = [all.get('a')!.smma!, ...Object.values(all.get('b')!)].map(
      ({ color, width, style }) => `${color} ${width} ${style}`,
    );
    expect(looks).toEqual([
      '#ffffff 2 solid',
      '#ffffff 2 dashed',
      '#ffffff 2 dotted',
      '#8c8c8c 1 solid',
      '#8c8c8c 1 dashed',
      '#8c8c8c 1 dotted',
    ]);
  });

  it('a chosen colour wins in every theme; the rest follows the theme', () => {
    const red = smma('a', { smma: { color: '#ff0000' } });
    expect(resolveLines([red], DARK).get('a')!.smma).toMatchObject({ color: '#ff0000', width: 2 });
    expect(resolveLines([red], MONO).get('a')!.smma).toMatchObject({
      color: '#ff0000',
      width: 2,
      style: 'solid',
    });
  });
});
