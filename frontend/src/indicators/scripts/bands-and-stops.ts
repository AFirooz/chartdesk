// Bands, channels, clouds and trailing stops, drawn on the price chart.
// One `export const` per indicator; `index.ts` loads every export of every file here.

import {
  AccelerationBands,
  BollingerBands,
  ChandeKrollStop,
  ChandelierExit,
  DonchianChannels,
  GannHiLo,
  KeltnerChannels,
  PSAR,
  SuperTrend,
  VolatilityStop,
} from 'trading-signals';
import { script } from '../script';

export const accelerationBands = script({ type: 'abands', name: 'Acceleration Bands', short: 'ABANDS' }, (s) => {
  const length = s.input.int('length', 'Length', 20, { min: 1, max: 2000 });
  const width = s.input.float('width', 'Width', 4, { min: 0.1, max: 50, step: 0.1 });
  const bands = s.run(new AccelerationBands(length, width));
  s.plot('upper', 'Upper', s.pick(bands, 'upper'), '#009688');
  s.plot('middle', 'Middle', s.pick(bands, 'middle'), '#9e9e9e');
  s.plot('lower', 'Lower', s.pick(bands, 'lower'), '#009688');
});

export const bollinger = script({ type: 'bb', name: 'Bollinger Bands (BB)', short: 'BB' }, (s) => {
  const length = s.input.int('length', 'Length', 20, { min: 1, max: 2000 });
  const multiplier = s.input.float('multiplier', 'Standard deviations', 2, { min: 0.1, max: 50, step: 0.1 });
  const source = s.input.source('source', 'Source', 'close');
  const bands = s.run(new BollingerBands(length, multiplier), source);
  s.plot('upper', 'Upper', s.pick(bands, 'upper'), '#2196f3');
  s.plot('middle', 'Basis', s.pick(bands, 'middle'), '#ff6d00');
  s.plot('lower', 'Lower', s.pick(bands, 'lower'), '#2196f3');
});

export const chandeKrollStop = script({ type: 'chandekroll', name: 'Chande Kroll Stop', short: 'CKS' }, (s) => {
  const length = s.input.int('length', 'ATR length', 10, { min: 1, max: 2000 });
  const multiplier = s.input.float('multiplier', 'Multiplier', 1, { min: 0.1, max: 50, step: 0.1 });
  const stopLength = s.input.int('stopLength', 'Stop length', 9, { min: 1, max: 2000 });
  s.warmup(length * 7);
  const out = s.run(new ChandeKrollStop({ interval: length, multiplier, stopInterval: stopLength }));
  s.plot('long', 'Long stop', s.pick(out, 'longStop'), '#26a69a');
  s.plot('short', 'Short stop', s.pick(out, 'shortStop'), '#ef5350');
});

export const chandelierExit = script({ type: 'chandelier', name: 'Chandelier Exit', short: 'CE' }, (s) => {
  const length = s.input.int('length', 'ATR length', 22, { min: 1, max: 2000 });
  const multiplier = s.input.float('multiplier', 'Multiplier', 3, { min: 0.1, max: 50, step: 0.1 });
  s.warmup(length * 7);
  const out = s.run(new ChandelierExit({ interval: length, multiplier }));
  s.plot('long', 'Long stop', s.pick(out, 'long'), '#26a69a');
  s.plot('short', 'Short stop', s.pick(out, 'short'), '#ef5350');
});

export const donchian = script({ type: 'dc', name: 'Donchian Channels (DC)', short: 'DC' }, (s) => {
  const length = s.input.int('length', 'Length', 20, { min: 1, max: 2000 });
  const bands = s.run(new DonchianChannels(length));
  s.plot('upper', 'Upper', s.pick(bands, 'upper'), '#2962ff');
  s.plot('middle', 'Basis', s.pick(bands, 'middle'), '#ff6d00');
  s.plot('lower', 'Lower', s.pick(bands, 'lower'), '#2962ff');
});

export const gannHilo = script({ type: 'gannhilo', name: 'Gann HiLo Activator', short: 'HiLo' }, (s) => {
  const high = s.input.int('highLength', 'High length', 13, { min: 1, max: 2000 });
  const low = s.input.int('lowLength', 'Low length', 21, { min: 1, max: 2000 });
  const out = s.run(new GannHiLo({ highInterval: high, lowInterval: low }));
  s.plot('up', 'Up trend', out.map((r) => (r?.trend === 'BULLISH' ? r.line : null)), '#26a69a', 2);
  s.plot('down', 'Down trend', out.map((r) => (r?.trend === 'BEARISH' ? r.line : null)), '#ef5350', 2);
});

// Ichimoku Cloud, as TradingView draws it. Each line is a range midpoint, the
// middle of the library's Donchian channel over its window (the library's own
// Ichimoku only answers once the longest window is full, so the shorter lines
// would start later than before F10). Span A and B are drawn `displacement - 1`
// bars ahead, Chikou (the close) `displacement - 1` bars back. Same type, input
// and line keys as before F10.


export const ichimoku = script({ type: 'ichimoku', name: 'Ichimoku Cloud', short: 'Ichimoku' }, (s) => {
  const conversion = s.input.int('conversion', 'Conversion line (Tenkan)', 9, { min: 1, max: 1000 });
  const base = s.input.int('base', 'Base line (Kijun)', 26, { min: 1, max: 1000 });
  const spanBLength = s.input.int('spanB', 'Leading span B', 52, { min: 1, max: 1000 });
  const displacement = s.input.int('displacement', 'Displacement', 26, { min: 1, max: 500 });
  const shift = displacement - 1;
  const midpoint = (length: number) => s.pick(s.run(new DonchianChannels(length)), 'middle');
  const tenkan = midpoint(conversion);
  const kijun = midpoint(base);
  const spanA = tenkan.map((t, i) => (t === null || kijun[i] === null ? null : (t + kijun[i]!) / 2));
  const closes = s.bars.map((bar) => bar.close);
  s.plot('tenkan', 'Conversion (Tenkan)', tenkan, '#2962ff');
  s.plot('kijun', 'Base (Kijun)', kijun, '#b71c1c');
  s.plot('chikou', 'Lagging (Chikou)', s.shift(closes, -shift), '#43a047');
  s.plot('spanA', 'Leading span A', s.shift(spanA, shift), '#a5d6a7');
  s.plot('spanB', 'Leading span B', s.shift(midpoint(spanBLength), shift), '#ef9a9a');
  s.cloud('spanA', 'spanB');
});

export const keltner = script({ type: 'kc', name: 'Keltner Channels (KC)', short: 'KC' }, (s) => {
  const length = s.input.int('length', 'EMA length', 20, { min: 1, max: 2000 });
  const atrLength = s.input.int('atrLength', 'ATR length', 10, { min: 1, max: 2000 });
  const multiplier = s.input.float('multiplier', 'Multiplier', 2, { min: 0.1, max: 50, step: 0.1 });
  s.warmup(Math.max(length, atrLength) * 4);
  const bands = s.run(new KeltnerChannels({ emaInterval: length, atrInterval: atrLength, multiplier }));
  s.plot('upper', 'Upper', s.pick(bands, 'upper'), '#2196f3');
  s.plot('middle', 'Basis', s.pick(bands, 'middle'), '#2196f3');
  s.plot('lower', 'Lower', s.pick(bands, 'lower'), '#2196f3');
});

// Drawn as two lines, below the bars while rising and above while falling, with a
// gap at each flip.


export const psar = script({ type: 'psar', name: 'Parabolic SAR', short: 'SAR' }, (s) => {
  const step = s.input.float('step', 'Start / step', 0.02, { min: 0.001, max: 1, step: 0.001 });
  const max = s.input.float('max', 'Maximum', 0.2, { min: 0.01, max: 1, step: 0.01 });
  // The library needs the maximum above the step.
  const sar = s.run(new PSAR({ accelerationStep: step, accelerationMax: Math.max(max, step + 0.001) }));
  const below = sar.map((v, i) => (v !== null && v <= s.bars[i]!.low ? v : null));
  const above = sar.map((v, i) => (v !== null && v >= s.bars[i]!.high ? v : null));
  s.plot('up', 'Rising', below, '#26a69a', 2);
  s.plot('down', 'Falling', above, '#ef5350', 2);
});

export const supertrend = script({ type: 'supertrend', name: 'Supertrend', short: 'Supertrend' }, (s) => {
  const length = s.input.int('length', 'ATR length', 10, { min: 1, max: 2000 });
  const multiplier = s.input.float('multiplier', 'Factor', 3, { min: 0.1, max: 50, step: 0.1 });
  s.warmup(length * 7);
  const out = s.run(new SuperTrend({ interval: length, multiplier }));
  s.plot('up', 'Up trend', out.map((r) => (r?.trend === 'BULLISH' ? r.supertrend : null)), '#26a69a', 2);
  s.plot('down', 'Down trend', out.map((r) => (r?.trend === 'BEARISH' ? r.supertrend : null)), '#ef5350', 2);
});

export const volatilityStop = script({ type: 'vstop', name: 'Volatility Stop', short: 'VStop' }, (s) => {
  const length = s.input.int('length', 'Length', 20, { min: 1, max: 2000 });
  const multiplier = s.input.float('multiplier', 'Multiplier', 2, { min: 0.1, max: 50, step: 0.1 });
  s.warmup(length * 7);
  const out = s.run(new VolatilityStop({ interval: length, multiplier }));
  s.plot('up', 'Up trend', out.map((r) => (r?.signal === 'BULLISH' ? r.stop : null)), '#26a69a', 2);
  s.plot('down', 'Down trend', out.map((r) => (r?.signal === 'BEARISH' ? r.stop : null)), '#ef5350', 2);
});
