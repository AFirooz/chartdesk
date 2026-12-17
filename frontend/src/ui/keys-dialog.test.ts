import { describe, expect, it } from 'vitest';
import type { KeyInfo, KeySource } from '../api/client';
import { keyChanges, removals } from './keys-dialog';

const key = (name: string, rest: Partial<KeyInfo> = {}): KeyInfo => ({
  name,
  label: name,
  secret: true,
  choices: [],
  set: false,
  from: null,
  ...rest,
});

const source = (keys: KeyInfo[]): KeySource => ({ source: 'X', asset_classes: ['fx'], enabled: false, keys });

describe('what the keys dialog saves', () => {
  it('saves a typed secret, trimmed, and nothing for a box left alone', () => {
    const sources = [source([key('TOKEN'), key('OTHER')])];
    expect(keyChanges(sources, new Map([['TOKEN', ' made-up ']]))).toEqual({ TOKEN: 'made-up' });
  });

  it('keeps a saved secret when its box was typed in and emptied again', () => {
    const sources = [source([key('TOKEN', { set: true, from: 'saved' })])];
    expect(keyChanges(sources, new Map([['TOKEN', '']]))).toEqual({});
  });

  it('saves a changed plain value, removes an emptied one, and skips an unchanged one', () => {
    const plain = { secret: false, set: true, from: 'saved' as const };
    const sources = [
      source([key('MODE', { ...plain, value: 'a' }), key('ID', { ...plain, value: '7' }), key('SAME', { ...plain, value: 's' })]),
    ];
    const typed = new Map([['MODE', 'b'], ['ID', ''], ['SAME', 's']]);
    expect(keyChanges(sources, typed)).toEqual({ MODE: 'b', ID: null });
  });

  it('never sends a key the environment sets', () => {
    const sources = [source([key('TOKEN', { set: true, from: 'environment' })])];
    expect(keyChanges(sources, new Map([['TOKEN', 'typed']]))).toEqual({});
  });

  it('removes only the keys saved in the app', () => {
    const keys = [key('A', { set: true, from: 'saved' }), key('B', { set: true, from: 'environment' }), key('C')];
    expect(removals(source(keys))).toEqual({ A: null });
  });
});
