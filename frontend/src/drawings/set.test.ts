// The drawings of the symbol on screen: what can be selected, moved and deleted, and what is saved.

import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { DrawingSet } from './set';
import { loadAllHidden, loadDrawings, loadLastStyles, type Drawing } from './store';

const btc = { assetClass: 'crypto', symbol: 'BTC/USD' } as const;
const eth = { assetClass: 'crypto', symbol: 'ETH/USD' } as const;

const line = (id: string, more: Partial<Drawing> = {}): Drawing =>
  ({ id, kind: 'line', a: { time: 0, price: 10 }, b: { time: 3600, price: 20 }, ...more }) as Drawing;
const up = (drawing: Drawing): Drawing =>
  drawing.kind === 'line' ? { ...drawing, a: { ...drawing.a, price: 99 } } : drawing;

const saved = (symbol: { assetClass: 'crypto'; symbol: string } = btc): Drawing[] =>
  loadDrawings(symbol.assetClass, symbol.symbol);
const ids = (drawings: readonly Drawing[]): string[] => drawings.map((drawing) => drawing.id);

describe('the drawings of the symbol on screen', () => {
  let log: boolean;
  let changes: number;
  let set: DrawingSet;

  /** A set on BTC/USD holding these drawings, with nothing selected. */
  function holding(...drawings: Drawing[]): void {
    for (const drawing of drawings) set.add(drawing);
    set.select(undefined);
    changes = 0;
  }

  beforeEach(() => {
    const items = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => items.get(key) ?? null,
      setItem: (key: string, value: string) => items.set(key, value),
      removeItem: (key: string) => items.delete(key),
    });
    log = false;
    changes = 0;
    set = new DrawingSet(() => log);
    set.onChange = () => changes++;
    set.open(btc);
  });

  afterEach(() => vi.unstubAllGlobals());

  describe('placing', () => {
    it('keeps a placed drawing, saved and selected', () => {
      changes = 0;
      set.add(line('a'));
      expect(ids(set.list())).toEqual(['a']);
      expect(set.current()?.id).toBe('a');
      expect(ids(saved())).toEqual(['a']);
      expect(changes).toBe(1);
    });

    it('saves nothing before a symbol is on screen', () => {
      const early = new DrawingSet(() => false);
      early.add(line('a'));
      early.setAllHidden(true);
      expect(ids(early.list())).toEqual(['a']);
      expect(saved()).toEqual([]);
      expect(loadAllHidden('crypto', 'BTC/USD')).toBe(false);
    });
  });

  describe('another symbol', () => {
    it('shows its own drawings and its own "hide all", with nothing selected', () => {
      set.add(line('a'));
      set.open(eth);
      expect(set.list()).toEqual([]);
      set.add(line('a', { locked: true })); // the same id, as after an import
      set.add(line('b'));
      set.setAllHidden(true);

      changes = 0;
      set.open(btc);
      expect(set.list()).toEqual([line('a')]);
      expect(set.allHidden).toBe(false);
      expect(changes).toBe(1);
      set.open(eth);
      expect(set.allHidden).toBe(true);
      set.setAllHidden(false);
      set.select('a');
      set.open(btc);
      expect(set.current()).toBeUndefined(); // not the drawing with the id selected on the other symbol
      expect(saved(eth)).toEqual([line('a', { locked: true }), line('b')]);
    });
  });

  describe('selecting', () => {
    it('selects a drawing on screen, and nothing', () => {
      holding(line('a'), line('b'));
      set.select('a');
      expect(set.current()?.id).toBe('a');
      set.select(undefined);
      expect(set.current()).toBeUndefined();
      expect(changes).toBe(2);
    });

    it('keeps the selection when asked for a drawing that is not there or not on screen', () => {
      holding(line('a'), line('hidden', { hidden: true }), line('log only', { showOn: 'log' }));
      set.select('a');
      changes = 0;
      for (const id of ['gone', 'hidden', 'log only']) set.select(id);
      expect(set.current()?.id).toBe('a');
      expect(changes).toBe(0);
    });

    it('selects a drawing set to one scale only while the chart is on that scale', () => {
      holding(line('log only', { showOn: 'log' }), line('linear only', { showOn: 'linear' }));
      set.select('linear only');
      expect(set.current()?.id).toBe('linear only');
      log = true;
      set.select('log only');
      expect(set.current()?.id).toBe('log only');
    });

    it('drops the selection when the scale changes and the drawing is no longer on it', () => {
      holding(line('linear only', { showOn: 'linear' }));
      set.select('linear only');
      log = true;
      changes = 0;
      set.refresh();
      expect(changes).toBe(1);
      log = false; // back: it is on screen again, but no longer selected
      expect(set.current()).toBeUndefined();
      expect(ids(set.list())).toEqual(['linear only']);
    });

    it('drops the selection when the selected drawing is hidden in its settings', () => {
      holding(line('a'));
      set.select('a');
      set.update(line('a', { hidden: true }), () => 0);
      set.update(line('a'), () => 0); // shown again: not selected again
      expect(set.current()).toBeUndefined();
    });
  });

  describe('"hide all"', () => {
    it('hides every drawing and drops the selection, without touching each one\'s own setting', () => {
      holding(line('a'), line('b', { hidden: true }));
      set.select('a');
      set.setAllHidden(true);
      expect(set.allHidden).toBe(true);
      expect(set.list().map((drawing) => set.isVisible(drawing))).toEqual([false, false]);
      expect(set.current()).toBeUndefined();
      set.select('a');
      expect(set.current()).toBeUndefined(); // nothing to select while all are hidden

      set.setAllHidden(false);
      expect(set.list().map((drawing) => set.isVisible(drawing))).toEqual([true, false]);
      expect(set.current()).toBeUndefined(); // the selection does not come back
      expect(saved()).toEqual([line('a'), line('b', { hidden: true })]);
    });

    it('is saved for its symbol only', () => {
      set.setAllHidden(true);
      expect(loadAllHidden('crypto', 'BTC/USD')).toBe(true);
      expect(loadAllHidden('crypto', 'ETH/USD')).toBe(false);
      set.setAllHidden(false);
      expect(loadAllHidden('crypto', 'BTC/USD')).toBe(false);
    });
  });

  describe('editing', () => {
    it('replaces the drawing with the same id and saves it', () => {
      holding(line('a'), line('b'));
      set.update(line('b', { locked: true }), () => 0);
      expect(set.list()).toEqual([line('a'), line('b', { locked: true })]);
      expect(saved()).toEqual([line('a'), line('b', { locked: true })]);
      expect(changes).toBe(1);
    });

    it('ignores a drawing it does not hold', () => {
      holding(line('a'));
      set.update(line('z', { locked: true }), () => 0);
      expect(set.list()).toEqual([line('a')]);
      expect(changes).toBe(0);
    });

    it('remembers a changed width and line style for the next drawing of its kind, not the colour', () => {
      holding(line('a'));
      set.update(line('a', { style: { color: '#ff0000', width: 3, line: 'dashed' } }), () => 0);
      expect(loadLastStyles()).toEqual({ line: { width: 3, line: 'dashed' } });
      set.update(line('a', { style: { color: '#ff0000', width: 3, line: 'dashed' }, locked: true }), () => 0);
      expect(loadLastStyles()).toEqual({ line: { width: 3, line: 'dashed' } });
    });

    it('gives a horizontal line made into a ray the time at mid-screen to start from', () => {
      const level: Drawing = { id: 'h', kind: 'hline', price: 50 };
      holding(level);
      set.update({ ...level, extend: 'right' }, () => 7200);
      expect(set.list()).toEqual([{ ...level, extend: 'right', time: 7200 }]);
      expect(saved()).toEqual([{ ...level, extend: 'right', time: 7200 }]);
    });
  });

  describe('dragging', () => {
    it('changes the drawing on screen at once and saves it only when the drag ends', () => {
      holding(line('a'), line('b'));
      set.move('a', up);
      set.move('a', up);
      expect(set.list()).toEqual([up(line('a')), line('b')]);
      expect(changes).toBe(2);
      set.select('b'); // a change of selection during the drag saves nothing
      set.refresh();
      expect(saved()).toEqual([line('a'), line('b')]);
      set.save();
      expect(saved()).toEqual([up(line('a')), line('b')]);
    });

    it('does not move a locked drawing', () => {
      holding(line('a', { locked: true }));
      set.move('a', up);
      set.save();
      expect(set.list()).toEqual([line('a', { locked: true })]);
      expect(saved()).toEqual([line('a', { locked: true })]);
    });

    it('ignores a drawing it does not hold', () => {
      holding(line('a'));
      set.move('z', up);
      expect(set.list()).toEqual([line('a')]);
      expect(changes).toBe(0);
    });
  });

  describe('deleting', () => {
    it('deletes one drawing and saves the rest; the selection goes with it', () => {
      holding(line('a'), line('b'));
      set.select('a');
      set.remove('a');
      expect(ids(set.list())).toEqual(['b']);
      expect(set.current()).toBeUndefined();
      expect(ids(saved())).toEqual(['b']);
    });

    it('keeps the selection when another drawing is deleted', () => {
      holding(line('a'), line('b'));
      set.select('a');
      set.remove('b');
      expect(set.current()?.id).toBe('a');
    });

    it('does not delete a locked drawing', () => {
      holding(line('a', { locked: true }));
      set.select('a');
      set.remove('a');
      expect(ids(set.list())).toEqual(['a']);
      expect(set.current()?.id).toBe('a');
      expect(changes).toBe(1); // the selection only
    });

    it('"delete all" keeps the locked drawings, and says beforehand how many will go', () => {
      holding(line('a'), line('b', { locked: true }), line('c'), line('d', { locked: true, hidden: true }));
      set.select('b');
      expect(set.deletableCount()).toBe(2);
      set.removeAll();
      expect(ids(set.list())).toEqual(['b', 'd']);
      expect(ids(saved())).toEqual(['b', 'd']);
      expect(set.deletableCount()).toBe(0);
      expect(set.current()?.id).toBe('b'); // a locked drawing stays selected
    });

    it('"delete all" drops the selection of a deleted drawing, and the saved entry when none is left', () => {
      holding(line('a'), line('b'));
      set.select('a');
      set.removeAll();
      expect(set.current()).toBeUndefined();
      expect(set.list()).toEqual([]);
      expect(saved()).toEqual([]);
      expect(localStorage.getItem('monkcharts.drawings.crypto.BTC/USD')).toBeNull();
    });
  });
});
