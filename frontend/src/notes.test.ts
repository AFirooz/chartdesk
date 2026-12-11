import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadNotes, noteFor, parseNotes, saveNotes, setNote } from './notes';

const btc = { assetClass: 'crypto', symbol: 'BTC/USD' } as const;
const eth = { assetClass: 'crypto', symbol: 'ETH/USD' } as const;
const btcStock = { assetClass: 'equity', symbol: 'BTC/USD' } as const;

describe('notes', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('keeps one note per symbol and asset class', () => {
    let notes = setNote({}, btc, 'support at 90k', 1);
    notes = setNote(notes, eth, 'range', 2);
    expect(noteFor(notes, btc)).toEqual({ text: 'support at 90k', edited: 1 });
    expect(noteFor(notes, eth)).toEqual({ text: 'range', edited: 2 });
    expect(noteFor(notes, btcStock)).toBeUndefined();
  });

  it('replaces the text and the edit time', () => {
    const notes = setNote(setNote({}, btc, 'a', 1), btc, 'ab', 5);
    expect(noteFor(notes, btc)).toEqual({ text: 'ab', edited: 5 });
  });

  it('removes a note cleared to blank', () => {
    const notes = setNote(setNote({}, btc, 'a', 1), btc, '  \n', 2);
    expect(noteFor(notes, btc)).toBeUndefined();
    expect(Object.keys(notes)).toEqual([]);
  });

  it('does not change the set it was given', () => {
    const before = setNote({}, btc, 'a', 1);
    setNote(before, btc, 'b', 2);
    expect(noteFor(before, btc)?.text).toBe('a');
  });

  it('drops malformed and blank entries on load', () => {
    expect(parseNotes(null)).toEqual({});
    expect(parseNotes([1])).toEqual({});
    expect(
      parseNotes({
        'crypto:BTC/USD': { text: 'ok', edited: 3 },
        'crypto:ETH/USD': { text: ' ', edited: 3 },
        'crypto:SOL/USD': { text: 'no time' },
        'crypto:X': 'text',
      }),
    ).toEqual({ 'crypto:BTC/USD': { text: 'ok', edited: 3 } });
  });

  it('saves and loads through storage', () => {
    const items = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => items.get(key) ?? null,
      setItem: (key: string, value: string) => items.set(key, value),
      removeItem: (key: string) => items.delete(key),
    });
    saveNotes(setNote({}, btc, 'line 1\nline 2', 7));
    expect(noteFor(loadNotes(), btc)).toEqual({ text: 'line 1\nline 2', edited: 7 });
  });
});
