import { afterEach, describe, expect, it, vi } from 'vitest';
import { barsKeyOf, loadView, opened, openingFor, openingOf, parseView, saveView, symbolOf, type View } from './view';

const FRESH: View = {
  assetClass: 'crypto',
  symbols: {},
  timeframe: '1d',
  timeframes: {},
  logScale: false,
  countdown: false,
  extendedHours: false,
};
const btc = { assetClass: 'crypto', symbol: 'BTC/USD' } as const;
const aapl = { assetClass: 'equity', symbol: 'AAPL' } as const;

describe('a saved view', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('is the fresh one when nothing usable is saved', () => {
    for (const raw of [undefined, null, 'text', 7, [1], {}]) expect(parseView(raw)).toEqual(FRESH);
  });

  it('comes back as it was saved', () => {
    const view: View = {
      assetClass: 'equity',
      symbols: { equity: 'SPY', crypto: 'ETH/USD' },
      timeframe: '1h',
      timeframes: { 'equity:SPY': '1h', 'crypto:ETH/USD': '1w' },
      logScale: true,
      countdown: true,
      extendedHours: true,
    };
    expect(parseView(structuredClone(view))).toEqual(view);
  });

  it('takes the default for each part that is malformed, and keeps the rest', () => {
    const view = parseView({
      assetClass: 'bonds',
      symbols: { equity: 'SPY', crypto: 5, fx: '', bonds: 'T10' },
      timeframe: '2h',
      timeframes: { 'equity:SPY': '4h', 'crypto:ETH/USD': '2h', 'fx:EUR/USD': null },
      logScale: 'yes',
      countdown: 1,
      extendedHours: true,
      zoom: 3,
    });
    expect(view).toEqual({
      ...FRESH,
      symbols: { equity: 'SPY' },
      timeframes: { 'equity:SPY': '4h' },
      extendedHours: true,
    });
  });

  it('survives symbols and timeframes that are not objects', () => {
    expect(parseView({ symbols: null, timeframes: 'all' })).toEqual(FRESH);
    expect(parseView({ symbols: ['AAPL'], timeframes: ['1h'] })).toEqual(FRESH);
  });

  it('opens what was saved on 1m on 5m: 1m left the toolbar', () => {
    const view = parseView({ timeframe: '1m', timeframes: { 'crypto:BTC/USD': '1m', 'equity:AAPL': '1h' } });
    expect(view.timeframe).toBe('5m');
    expect(view.timeframes).toEqual({ 'crypto:BTC/USD': '5m', 'equity:AAPL': '1h' });
  });

  it('saves and loads through storage', () => {
    const items = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => items.get(key) ?? null,
      setItem: (key: string, value: string) => items.set(key, value),
      removeItem: (key: string) => items.delete(key),
    });
    expect(loadView()).toEqual(FRESH);
    const view = opened(FRESH, { ...aapl, timeframe: '15m', extendedHours: true }, 'AAPL');
    saveView(view);
    expect(loadView()).toEqual(view);
    expect([...items.keys()]).toEqual(['monkcharts.view']);
  });
});

describe('what a view opens', () => {
  it('opens the first symbol of an asset class that has none yet', () => {
    expect(symbolOf(FRESH, 'crypto')).toEqual(btc);
    expect(symbolOf(FRESH, 'equity')).toEqual(aapl);
    expect(symbolOf(FRESH, 'fx')).toEqual({ assetClass: 'fx', symbol: 'EUR/USD' });
  });

  it('opens the last symbol of an asset class', () => {
    const view = { ...FRESH, symbols: { equity: 'SPY' } };
    expect(symbolOf(view, 'equity')).toEqual({ assetClass: 'equity', symbol: 'SPY' });
    expect(symbolOf(view, 'crypto')).toEqual(btc);
  });

  it('opens again on the chart it holds', () => {
    const view: View = { ...FRESH, assetClass: 'equity', symbols: { equity: 'SPY' }, timeframe: '4h', extendedHours: true };
    expect(openingOf(view)).toEqual({ assetClass: 'equity', symbol: 'SPY', timeframe: '4h', extendedHours: true });
    expect(openingOf(FRESH)).toEqual({ ...btc, timeframe: '1d', extendedHours: false });
  });

  it('opens a symbol on its own last timeframe', () => {
    const view: View = { ...FRESH, timeframe: '1h', timeframes: { 'equity:AAPL': '15m' }, extendedHours: true };
    expect(openingFor(view, aapl)).toEqual({ ...aapl, timeframe: '15m', extendedHours: true });
  });

  it('opens a symbol never opened on the timeframe on screen', () => {
    const view: View = { ...FRESH, timeframe: '1h', timeframes: { 'crypto:AAPL': '15m' } };
    expect(openingFor(view, aapl)).toEqual({ ...aapl, timeframe: '1h', extendedHours: false });
  });

  it('builds on the chart being opened when one is given', () => {
    const view: View = { ...FRESH, timeframe: '1h', timeframes: { 'crypto:BTC/USD': '1w' } };
    const loading = { ...aapl, timeframe: '5m', extendedHours: true } as const;
    expect(openingFor(view, { assetClass: 'equity', symbol: 'SPY' }, loading)).toEqual({
      assetClass: 'equity',
      symbol: 'SPY',
      timeframe: '5m',
      extendedHours: true,
    });
    expect(openingFor(view, btc, loading)).toEqual({ ...btc, timeframe: '1w', extendedHours: true });
  });

  it('takes only the symbol from what it is given', () => {
    const listed = { ...aapl, name: 'Apple Inc.', timeframe: '1w' };
    expect(openingFor(FRESH, listed)).toEqual({ ...aapl, timeframe: '1d', extendedHours: false });
  });
});

describe('the bars of an opening', () => {
  it('are regular-hours bars for a stock, extended with the toggle on', () => {
    expect(barsKeyOf({ ...aapl, timeframe: '5m', extendedHours: false })).toEqual({ ...aapl, timeframe: '5m', session: 'regular' });
    expect(barsKeyOf({ ...aapl, timeframe: '5m', extendedHours: true })).toEqual({ ...aapl, timeframe: '5m', session: 'extended' });
  });

  it('are the same for crypto and FX whatever the toggle says', () => {
    for (const symbol of [btc, { assetClass: 'fx', symbol: 'EUR/USD' } as const]) {
      const off = barsKeyOf({ ...symbol, timeframe: '1h', extendedHours: false });
      const on = barsKeyOf({ ...symbol, timeframe: '1h', extendedHours: true });
      expect(off).toEqual({ ...symbol, timeframe: '1h', session: 'extended' });
      expect(on).toEqual(off);
    }
  });

  it('are the same bars for a listed symbol kept ahead and then opened', () => {
    const view: View = { ...FRESH, timeframe: '1h', timeframes: { 'equity:AAPL': '15m' } };
    const kept = barsKeyOf(openingFor(view, aapl));
    const clicked = barsKeyOf(openingFor(view, aapl, openingOf(view)));
    expect(clicked).toEqual(kept);
    expect(kept).toEqual({ ...aapl, timeframe: '15m', session: 'regular' });
  });
});

describe('a chart that loaded', () => {
  const view: View = {
    ...FRESH,
    symbols: { crypto: 'ETH/USD' },
    timeframes: { 'crypto:ETH/USD': '1d' },
    logScale: true,
    countdown: true,
  };

  it('becomes the chart of the view', () => {
    const next = opened(view, { assetClass: 'equity', symbol: 'aapl', timeframe: '15m', extendedHours: true }, 'AAPL');
    expect(next).toEqual({
      assetClass: 'equity',
      symbols: { crypto: 'ETH/USD', equity: 'AAPL' }, // as the provider spells it
      timeframe: '15m',
      timeframes: { 'crypto:ETH/USD': '1d', 'equity:AAPL': '15m' },
      logScale: true,
      countdown: true,
      extendedHours: true,
    });
    expect(openingOf(next)).toEqual({ ...aapl, timeframe: '15m', extendedHours: true });
  });

  it('replaces the last timeframe of its symbol', () => {
    const next = opened(view, { assetClass: 'crypto', symbol: 'ETH/USD', timeframe: '4h', extendedHours: false }, 'ETH/USD');
    expect(next.timeframes).toEqual({ 'crypto:ETH/USD': '4h' });
  });

  it('does not change the view it was given', () => {
    const before = structuredClone(view);
    opened(view, { ...aapl, timeframe: '15m', extendedHours: true }, 'AAPL');
    expect(view).toEqual(before);
  });
});
