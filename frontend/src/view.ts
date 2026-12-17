// The view: how the chart is shown (the instrument on screen, the scale and the toggles),
// and what each asset class and instrument last opened on. It holds only charts that
// loaded: a click makes an Opening, and the view takes it up once its bars are on screen.

import {
  CHART_TIMEFRAMES,
  symbolKey,
  type AssetClass,
  type BarsKey,
  type ChartTimeframe,
  type SymbolRef,
} from './api/client';
import { load, save } from './storage';

const VIEW_KEY = 'monkcharts.view';
const FIRST_SYMBOL: Record<AssetClass, string> = {
  crypto: 'BTC/USD',
  equity: 'AAPL',
  fx: 'EUR/USD',
};
const ASSET_CLASSES = Object.keys(FIRST_SYMBOL) as AssetClass[];

export interface View {
  readonly assetClass: AssetClass;
  readonly symbols: Readonly<Partial<Record<AssetClass, string>>>; // last symbol per asset class
  readonly timeframe: ChartTimeframe;
  readonly timeframes: Readonly<Record<string, ChartTimeframe>>; // last timeframe per symbol, by symbolKey
  readonly logScale: boolean;
  readonly countdown: boolean; // the time left in the current bar, under the last price
  readonly extendedHours: boolean; // stocks: pre-market and after-hours bars too, not only 09:30-16:00
}

/** What the chart is asked to open. */
export interface Opening extends SymbolRef {
  timeframe: ChartTimeframe;
  extendedHours: boolean;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

function validTimeframe(value: unknown): ChartTimeframe | undefined {
  if (value === '1m') return '5m'; // 1m left the toolbar
  return CHART_TIMEFRAMES.includes(value as ChartTimeframe) ? (value as ChartTimeframe) : undefined;
}

/** The saved view with every part checked: what is missing or malformed takes its default. */
export function parseView(raw: unknown): View {
  const saved = isRecord(raw) ? raw : {};
  const symbols: Partial<Record<AssetClass, string>> = {};
  const timeframes: Record<string, ChartTimeframe> = {};
  if (isRecord(saved.symbols)) {
    for (const assetClass of ASSET_CLASSES) {
      const symbol = saved.symbols[assetClass];
      if (typeof symbol === 'string' && symbol !== '') symbols[assetClass] = symbol;
    }
  }
  if (isRecord(saved.timeframes)) {
    for (const [key, value] of Object.entries(saved.timeframes)) {
      const timeframe = validTimeframe(value);
      if (timeframe) timeframes[key] = timeframe;
    }
  }
  return {
    assetClass: ASSET_CLASSES.includes(saved.assetClass as AssetClass) ? (saved.assetClass as AssetClass) : 'crypto',
    symbols,
    timeframe: validTimeframe(saved.timeframe) ?? '1d',
    timeframes,
    logScale: saved.logScale === true,
    countdown: saved.countdown === true,
    extendedHours: saved.extendedHours === true,
  };
}

export function loadView(): View {
  return parseView(load(VIEW_KEY));
}

export function saveView(view: View): void {
  save(VIEW_KEY, view);
}

/** The symbol an asset class opens on: its last one, or a first one when it has none. */
export function symbolOf(view: View, assetClass: AssetClass): SymbolRef {
  return { assetClass, symbol: view.symbols[assetClass] ?? FIRST_SYMBOL[assetClass] };
}

/** The chart of the view: the one on screen, or at start the one to open again. */
export function openingOf(view: View): Opening {
  return {
    ...symbolOf(view, view.assetClass),
    timeframe: view.timeframe,
    extendedHours: view.extendedHours,
  };
}

/**
 * A symbol as it opens: on its own last timeframe, or on `base`'s when it has none, and
 * with `base`'s extended hours. `base` is the chart on screen unless another is given.
 */
export function openingFor(view: View, { assetClass, symbol }: SymbolRef, base = openingOf(view)): Opening {
  return {
    assetClass,
    symbol,
    timeframe: view.timeframes[symbolKey({ assetClass, symbol })] ?? base.timeframe,
    extendedHours: base.extendedHours,
  };
}

/**
 * The bars an opening shows. Only stocks have regular hours; every other asset class
 * has one name for its bars, so the stocks' toggle never makes them load again.
 */
export function barsKeyOf({ assetClass, symbol, timeframe, extendedHours }: Opening): BarsKey {
  const session = assetClass === 'equity' && !extendedHours ? 'regular' : 'extended';
  return { assetClass, symbol, timeframe, session };
}

/** The view once `opening` is on screen. `symbol`: as the provider spells it. */
export function opened(view: View, opening: Opening, symbol: string): View {
  const { assetClass, timeframe, extendedHours } = opening;
  return {
    ...view,
    assetClass,
    symbols: { ...view.symbols, [assetClass]: symbol },
    timeframe,
    timeframes: { ...view.timeframes, [symbolKey({ assetClass, symbol })]: timeframe },
    extendedHours,
  };
}
