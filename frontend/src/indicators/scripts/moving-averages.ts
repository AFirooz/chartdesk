// Moving averages, drawn on the price chart.
// One `export const` per indicator; `index.ts` loads every export of every file here.

import {
  ALMA,
  Alligator,
  DEMA,
  DMA,
  EMA,
  FRAMA,
  HMA,
  HTTrendline,
  KAMA,
  LinearRegression,
  MAMA,
  McGinleyDynamic,
  RMA,
  SMA,
  SMA15,
  SuperSmoother,
  T3,
  TEMA,
  TRIMA,
  VIDYA,
  VWMA,
  WMA,
  WSMA,
  ZLEMA,
} from 'trading-signals';
import { script } from '../script';

// Bill Williams' Alligator: smoothed averages of the bar's midpoint. The library
// delays each line by its shift, so a line ends on the last bar instead of being
// drawn ahead of it as on TradingView.


export const alligator = script({ type: 'alligator', name: 'Williams Alligator', short: 'Alligator' }, (s) => {
  const jaw = s.input.int('jaw', 'Jaw length', 13, { min: 1, max: 2000 });
  const jawShift = s.input.int('jawShift', 'Jaw offset', 8, { min: 0, max: 500 });
  const teeth = s.input.int('teeth', 'Teeth length', 8, { min: 1, max: 2000 });
  const teethShift = s.input.int('teethShift', 'Teeth offset', 5, { min: 0, max: 500 });
  const lips = s.input.int('lips', 'Lips length', 5, { min: 1, max: 2000 });
  const lipsShift = s.input.int('lipsShift', 'Lips offset', 3, { min: 0, max: 500 });
  s.warmup(Math.max(jaw, teeth, lips) * 7);
  const out = s.run(
    new Alligator({
      jawInterval: jaw,
      jawShift,
      teethInterval: teeth,
      teethShift,
      lipsInterval: lips,
      lipsShift,
    }),
  );
  s.plot('jaw', 'Jaw', s.pick(out, 'jaw'), '#2962ff');
  s.plot('teeth', 'Teeth', s.pick(out, 'teeth'), '#e91e63');
  s.plot('lips', 'Lips', s.pick(out, 'lips'), '#66bb6a');
});

export const alma = script({ type: 'alma', name: 'Arnaud Legoux Moving Average (ALMA)', short: 'ALMA' }, (s) => {
  const length = s.input.int('length', 'Length', 9, { min: 1, max: 2000 });
  const offset = s.input.float('offset', 'Offset', 0.85, { min: 0, max: 1, step: 0.05 });
  const sigma = s.input.float('sigma', 'Sigma', 6, { min: 0.1, max: 100, step: 0.5 });
  const source = s.input.source('source', 'Source', 'close');
  s.plot('alma', 'ALMA', s.run(new ALMA(length, offset, sigma), source), '#26c6da', 2);
});

export const dema = script({ type: 'dema', name: 'Double Exponential Moving Average (DEMA)', short: 'DEMA' }, (s) => {
  const length = s.input.int('length', 'Length', 20, { min: 1, max: 2000 });
  const source = s.input.source('source', 'Source', 'close');
  s.warmup(length * 6);
  s.plot('dema', 'DEMA', s.run(new DEMA(length), source), '#e91e63', 2);
});

export const dma = script({ type: 'dma', name: 'Dual Moving Average (DMA)', short: 'DMA' }, (s) => {
  const short = s.input.int('short', 'Short length', 10, { min: 1, max: 2000 });
  const long = s.input.int('long', 'Long length', 50, { min: 1, max: 2000 });
  const source = s.input.source('source', 'Source', 'close');
  const out = s.run(new DMA(short, long), source);
  s.plot('short', 'Short', s.pick(out, 'short'), '#26a69a', 2);
  s.plot('long', 'Long', s.pick(out, 'long'), '#ef5350', 2);
});

// Seeded with the first value, not an SMA: the first bars after the warm-up can differ slightly from TradingView.


export const ema = script({ type: 'ema', name: 'Exponential Moving Average (EMA)', short: 'EMA' }, (s) => {
  const length = s.input.int('length', 'Length', 20, { min: 1, max: 2000 });
  const source = s.input.source('source', 'Source', 'close');
  s.warmup(length * 4);
  s.plot('ema', 'EMA', s.run(new EMA(length), source), '#ff9800', 2);
});

// The library needs an even length; an odd one is rounded up.


export const frama = script({ type: 'frama', name: 'Fractal Adaptive Moving Average (FRAMA)', short: 'FRAMA' }, (s) => {
  const length = s.input.int('length', 'Length', 16, { min: 2, max: 2000 });
  const source = s.input.source('source', 'Source', 'close');
  s.warmup(length * 4);
  s.plot('frama', 'FRAMA', s.run(new FRAMA(length + (length % 2)), source), '#f06292', 2);
});

export const hma = script({ type: 'hma', name: 'Hull Moving Average (HMA)', short: 'HMA' }, (s) => {
  const length = s.input.int('length', 'Length', 20, { min: 2, max: 2000 });
  const source = s.input.source('source', 'Source', 'close');
  s.plot('hma', 'HMA', s.run(new HMA(length), source), '#ffeb3b', 2);
});

export const htTrendline = script({ type: 'httrendline', name: 'Hilbert Transform Instantaneous Trendline', short: 'HT Trendline' }, (s) => {
  const source = s.input.source('source', 'Source', 'close');
  s.warmup(200);
  s.plot('trendline', 'Trendline', s.run(new HTTrendline(), source), '#7e57c2', 2);
});

export const kama = script({ type: 'kama', name: "Kaufman's Adaptive Moving Average (KAMA)", short: 'KAMA' }, (s) => {
  const length = s.input.int('length', 'Length', 10, { min: 2, max: 2000 });
  const source = s.input.source('source', 'Source', 'close');
  s.warmup(length * 4);
  s.plot('kama', 'KAMA', s.run(new KAMA(length), source), '#ff5722', 2);
});

// Least Squares Moving Average: the end of a regression line fitted to the last
// `length` values, read `offset` bars back (TradingView's ta.linreg). The library
// fits the line; the end point is read from its slope and intercept. Same type,
// input and line keys as before F10, so saved charts load unchanged.


export const lsma = script(
  {
    type: 'lsma',
    name: 'Least Squares Moving Average (LSMA)',
    short: 'LSMA',
    title: (inputs) =>
      `LSMA ${inputs.length} ${inputs.source}${inputs.offset ? ` offset ${inputs.offset}` : ''}`,
  },
  (s) => {
    const length = s.input.int('length', 'Length', 25, { min: 2, max: 2000 });
    const offset = s.input.int('offset', 'Offset', 0, { min: -500, max: 500 });
    const source = s.input.source('source', 'Source', 'close');
    const fits = s.run(new LinearRegression(length), source);
    const ends = fits.map((fit) => (fit ? fit.intercept + fit.slope * (length - 1 - offset) : null));
    s.plot('lsma', 'LSMA', ends, '#ab47bc', 2);
  },
);

export const mama = script({ type: 'mama', name: 'MESA Adaptive Moving Average (MAMA)', short: 'MAMA' }, (s) => {
  const fast = s.input.float('fastLimit', 'Fast limit', 0.5, { min: 0.01, max: 1, step: 0.01 });
  const slow = s.input.float('slowLimit', 'Slow limit', 0.05, { min: 0.01, max: 1, step: 0.01 });
  const source = s.input.source('source', 'Source', 'close');
  s.warmup(200);
  const out = s.run(new MAMA({ fastLimit: fast, slowLimit: slow }), source);
  s.plot('mama', 'MAMA', s.pick(out, 'mama'), '#ef5350', 2);
  s.plot('fama', 'FAMA', s.pick(out, 'fama'), '#42a5f5', 2);
});

export const mcginley = script({ type: 'mcginley', name: 'McGinley Dynamic', short: 'McGinley' }, (s) => {
  const length = s.input.int('length', 'Length', 14, { min: 1, max: 2000 });
  const source = s.input.source('source', 'Source', 'close');
  s.warmup(length * 4);
  s.plot('mcginley', 'McGinley', s.run(new McGinleyDynamic(length), source), '#607d8b', 2);
});

// Wilder's average seeded with the first value; SMMA is the same average seeded with an SMA.


export const rma = script({ type: 'rma', name: 'Running Moving Average (RMA)', short: 'RMA' }, (s) => {
  const length = s.input.int('length', 'Length', 14, { min: 1, max: 2000 });
  const source = s.input.source('source', 'Source', 'close');
  s.warmup(length * 7);
  s.plot('rma', 'RMA', s.run(new RMA(length), source), '#8bc34a', 2);
});

export const sma = script({ type: 'sma', name: 'Simple Moving Average (SMA)', short: 'SMA' }, (s) => {
  const length = s.input.int('length', 'Length', 20, { min: 1, max: 2000 });
  const source = s.input.source('source', 'Source', 'close');
  s.plot('sma', 'SMA', s.run(new SMA(length), source), '#2962ff', 2);
});

export const sma15 = script({ type: 'sma15', name: "Spencer's 15-Point Moving Average", short: 'SMA15' }, (s) => {
  const source = s.input.source('source', 'Source', 'close');
  s.plot('sma15', 'SMA15', s.run(new SMA15(15), source), '#90a4ae', 2);
});

// Smoothed Moving Average (TradingView's ta.rma): seeded with the simple average
// of the first `length` values, then Wilder's smoothing. The library's WSMA.
// Same type, input and line keys as before F10.


export const smma = script({ type: 'smma', name: 'Smoothed Moving Average (SMMA)', short: 'SMMA' }, (s) => {
  const length = s.input.int('length', 'Length', 7, { min: 1, max: 2000 });
  const source = s.input.source('source', 'Source', 'close');
  s.warmup(length * 7); // the seed's weight is then under 0.1%
  s.plot('smma', 'SMMA', s.run(new WSMA(length), source), '#4caf50', 2);
});

export const superSmoother = script({ type: 'supersmoother', name: 'Ehlers Super Smoother', short: 'SuperSmoother' }, (s) => {
  const length = s.input.int('length', 'Length', 20, { min: 2, max: 2000 });
  const source = s.input.source('source', 'Source', 'close');
  s.warmup(length * 4);
  s.plot('supersmoother', 'SuperSmoother', s.run(new SuperSmoother(length), source), '#009688', 2);
});

export const t3 = script({ type: 't3', name: 'Tillson T3 Moving Average', short: 'T3' }, (s) => {
  const length = s.input.int('length', 'Length', 5, { min: 1, max: 2000 });
  const factor = s.input.float('volumeFactor', 'Volume factor', 0.7, { min: 0, max: 1, step: 0.05 });
  const source = s.input.source('source', 'Source', 'close');
  s.warmup(length * 12); // six chained EMAs
  s.plot('t3', 'T3', s.run(new T3(length, factor), source), '#ffa726', 2);
});

export const tema = script({ type: 'tema', name: 'Triple Exponential Moving Average (TEMA)', short: 'TEMA' }, (s) => {
  const length = s.input.int('length', 'Length', 20, { min: 1, max: 2000 });
  const source = s.input.source('source', 'Source', 'close');
  s.warmup(length * 8);
  s.plot('tema', 'TEMA', s.run(new TEMA(length), source), '#9c27b0', 2);
});

export const trima = script({ type: 'trima', name: 'Triangular Moving Average (TRIMA)', short: 'TRIMA' }, (s) => {
  const length = s.input.int('length', 'Length', 20, { min: 2, max: 2000 });
  const source = s.input.source('source', 'Source', 'close');
  s.plot('trima', 'TRIMA', s.run(new TRIMA(length), source), '#795548', 2);
});

export const vidya = script({ type: 'vidya', name: 'Variable Index Dynamic Average (VIDYA)', short: 'VIDYA' }, (s) => {
  const length = s.input.int('length', 'Length', 20, { min: 2, max: 2000 });
  const source = s.input.source('source', 'Source', 'close');
  s.warmup(length * 4);
  s.plot('vidya', 'VIDYA', s.run(new VIDYA(length), source), '#cddc39', 2);
});

// Weighted by each bar's volume, over its close.


export const vwma = script({ type: 'vwma', name: 'Volume Weighted Moving Average (VWMA)', short: 'VWMA' }, (s) => {
  const length = s.input.int('length', 'Length', 20, { min: 1, max: 2000 });
  s.plot('vwma', 'VWMA', s.run(new VWMA(length)), '#5c6bc0', 2);
});

export const wma = script({ type: 'wma', name: 'Weighted Moving Average (WMA)', short: 'WMA' }, (s) => {
  const length = s.input.int('length', 'Length', 20, { min: 1, max: 2000 });
  const source = s.input.source('source', 'Source', 'close');
  s.plot('wma', 'WMA', s.run(new WMA(length), source), '#00bcd4', 2);
});

export const zlema = script({ type: 'zlema', name: 'Zero Lag Exponential Moving Average (ZLEMA)', short: 'ZLEMA' }, (s) => {
  const length = s.input.int('length', 'Length', 20, { min: 2, max: 2000 });
  const source = s.input.source('source', 'Source', 'close');
  s.warmup(length * 4);
  s.plot('zlema', 'ZLEMA', s.run(new ZLEMA(length), source), '#03a9f4', 2);
});
