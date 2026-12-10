import { describe, expect, it } from 'vitest';
import { LSMA } from './lsma';
import { clearFormat, createInstance, migrateV1, resolveLines, restore, withFormat } from './store';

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

describe('line looks per theme', () => {
  const smma = (id: string, lines = {}) => restore({ id, type: 'smma', lines })!;

  it('a save from before themes keeps only what differs from the defaults', () => {
    const instance = migrateV1({
      id: 'a',
      type: 'smma',
      lines: { smma: { color: '#4CAF50', width: 3, style: 'solid', visible: false } },
    })!;
    expect(instance.lines.smma).toEqual({ width: 3, visible: false });
  });

  it('every theme starts with each indicator\'s own colours', () => {
    const look = { color: '#4caf50', width: 2, style: 'solid', visible: true };
    expect(resolveLines([smma('a')], 'dark').get('a')!.smma).toEqual(look);
    expect(resolveLines([smma('a')], 'mono').get('a')!.smma).toEqual(look);
  });

  it('a choice made in Dark shows in every theme; one made in Mono shows in Mono only', () => {
    let choice = smma('a').lines.smma!;
    choice = withFormat(choice, { color: '#ff0000', width: 3 }, 'dark');
    choice = withFormat(choice, { color: '#ffffff' }, 'mono');
    expect(choice).toEqual({ visible: true, color: '#ff0000', width: 3, themes: { mono: { color: '#ffffff' } } });
    const instance = { ...smma('a'), lines: { smma: choice } };
    expect(resolveLines([instance], 'dark').get('a')!.smma).toMatchObject({ color: '#ff0000', width: 3 });
    expect(resolveLines([instance], 'mono').get('a')!.smma).toMatchObject({ color: '#ffffff', width: 3 });
    expect(restore(JSON.parse(JSON.stringify(instance)))).toEqual(instance); // survives a save
  });

  it('Defaults clears only the current theme\'s choices', () => {
    const choice = { visible: false, color: '#ff0000', themes: { mono: { color: '#ffffff' } } };
    expect(clearFormat(choice, 'mono')).toEqual({ visible: false, color: '#ff0000' });
    expect(clearFormat(choice, 'dark')).toEqual({ visible: false, themes: { mono: { color: '#ffffff' } } });
  });
});
