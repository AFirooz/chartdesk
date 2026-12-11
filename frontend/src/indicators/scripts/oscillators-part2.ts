// Momentum oscillators, each in its own pane under the price chart.
// One `export const` per indicator; `index.ts` loads every export of every file here.

import {
  EMA,
  PMO,
  PPO,
  PSL,
  PremierStochastic,
  ProjectionOscillator,
  QQE,
  Qstick,
  RCI,
  REI,
  RMI,
  ROC,
  RSI,
  RelativeVigorIndex,
  SMA,
  SMI,
  STC,
  StochasticOscillator,
  StochasticRSI,
  TRIX,
  TSI,
  UltimateOscillator,
  WaveTrend,
  WilliamsR,
} from 'trading-signals';
import { script } from '../script';

export const pmo = script({ type: 'pmo', name: 'Price Momentum Oscillator (PMO)', short: 'PMO' }, (s) => {
  const first = s.input.int('first', 'First smoothing', 35, { min: 1, max: 2000 });
  const second = s.input.int('second', 'Second smoothing', 20, { min: 1, max: 2000 });
  const signal = s.input.int('signal', 'Signal length', 10, { min: 1, max: 2000 });
  const source = s.input.source('source', 'Source', 'close');
  s.pane({ format: 3 });
  s.warmup((first + second) * 4);
  const out = s.run(new PMO({ smoothing1: first, smoothing2: second, signalInterval: signal }), source);
  s.plot('pmo', 'PMO', s.pick(out, 'pmo'), '#2962ff');
  s.plot('signal', 'Signal', s.pick(out, 'signal'), '#ff6d00');
  s.level(0);
});

export const ppo = script({ type: 'ppo', name: 'Percentage Price Oscillator (PPO)', short: 'PPO' }, (s) => {
  const fast = s.input.int('fast', 'Fast length', 12, { min: 1, max: 2000 });
  const slow = s.input.int('slow', 'Slow length', 26, { min: 1, max: 2000 });
  const source = s.input.source('source', 'Source', 'close');
  s.pane();
  s.warmup(slow * 6);
  s.plot('ppo', 'PPO', s.run(new PPO({ fastPeriod: fast, slowPeriod: slow }), source), '#2962ff');
  s.level(0);
});

export const premierStochastic = script({ type: 'pso', name: 'Premier Stochastic Oscillator', short: 'PSO' }, (s) => {
  const length = s.input.int('length', 'Stochastic length', 8, { min: 1, max: 2000 });
  const smooth = s.input.int('smooth', 'Smoothing', 3, { min: 1, max: 2000 });
  s.pane();
  s.warmup((length + smooth) * 6);
  s.plot('pso', 'PSO', s.run(new PremierStochastic({ stochInterval: length, smoothInterval: smooth })), '#2962ff');
  s.level(0.9);
  s.level(0.2);
  s.level(-0.2);
  s.level(-0.9);
});

export const projectionOscillator = script({ type: 'po', name: 'Projection Oscillator', short: 'PO' }, (s) => {
  const length = s.input.int('length', 'Length', 14, { min: 2, max: 2000 });
  s.pane();
  s.plot('po', 'PO', s.run(new ProjectionOscillator({ interval: length })), '#2962ff');
  s.level(80);
  s.level(20);
});

export const psychologicalLine = script({ type: 'psl', name: 'Psychological Line', short: 'PSL' }, (s) => {
  const length = s.input.int('length', 'Length', 12, { min: 1, max: 2000 });
  const source = s.input.source('source', 'Source', 'close');
  s.pane();
  s.plot('psl', 'PSL', s.run(new PSL({ interval: length }), source), '#2962ff');
  s.level(75);
  s.level(25);
});

export const qqe = script({ type: 'qqe', name: 'Quantitative Qualitative Estimation (QQE)', short: 'QQE' }, (s) => {
  const rsiLength = s.input.int('rsiLength', 'RSI length', 14, { min: 1, max: 2000 });
  const smooth = s.input.int('smooth', 'Smoothing', 5, { min: 1, max: 2000 });
  const factor = s.input.float('factor', 'Fast factor', 4.236, { min: 0.1, max: 50, step: 0.001 });
  const source = s.input.source('source', 'Source', 'close');
  s.pane();
  s.warmup(rsiLength * 10);
  const out = s.run(new QQE({ rsiInterval: rsiLength, smoothInterval: smooth, fastFactor: factor }), source);
  s.plot('rsi', 'Smoothed RSI', s.pick(out, 'rsiMa'), '#2962ff', 2);
  s.plot('trail', 'Trailing line', s.pick(out, 'trailingStop'), '#ff6d00');
  s.level(50);
});

export const qstick = script({ type: 'qstick', name: 'Qstick', short: 'Qstick' }, (s) => {
  const length = s.input.int('length', 'Length', 8, { min: 1, max: 2000 });
  s.pane({ format: 'price' });
  s.plot('qstick', 'Qstick', s.run(new Qstick(length)), '#2962ff');
  s.level(0);
});

export const rci = script({ type: 'rci', name: 'Rank Correlation Index (RCI)', short: 'RCI' }, (s) => {
  const length = s.input.int('length', 'Length', 9, { min: 2, max: 2000 });
  const source = s.input.source('source', 'Source', 'close');
  s.pane();
  s.plot('rci', 'RCI', s.run(new RCI(length), source), '#2962ff');
  s.level(80);
  s.level(0);
  s.level(-80);
});

export const rei = script({ type: 'rei', name: 'Range Expansion Index (REI)', short: 'REI' }, (s) => {
  const length = s.input.int('length', 'Length', 8, { min: 1, max: 2000 });
  s.pane();
  s.plot('rei', 'REI', s.run(new REI(length)), '#2962ff');
  s.level(60);
  s.level(0);
  s.level(-60);
});

export const rmi = script({ type: 'rmi', name: 'Relative Momentum Index (RMI)', short: 'RMI' }, (s) => {
  const length = s.input.int('length', 'Length', 14, { min: 1, max: 2000 });
  const lookback = s.input.int('lookback', 'Momentum length', 5, { min: 1, max: 2000 });
  const source = s.input.source('source', 'Source', 'close');
  s.pane();
  s.warmup(length * 7);
  s.plot('rmi', 'RMI', s.run(new RMI({ interval: length, momentum: lookback }), source), '#7e57c2');
  s.level(70);
  s.level(30);
});

export const roc = script({ type: 'roc', name: 'Rate of Change (ROC)', short: 'ROC' }, (s) => {
  const length = s.input.int('length', 'Length', 9, { min: 1, max: 2000 });
  const source = s.input.source('source', 'Source', 'close');
  s.pane();
  // The library gives a fraction; TradingView reads it in percent.
  const roc = s.run(new ROC(length), source).map((value) => (value === null ? null : value * 100));
  s.plot('roc', 'ROC', roc, '#2962ff');
  s.level(0);
});

export const rsi = script({ type: 'rsi', name: 'Relative Strength Index (RSI)', short: 'RSI' }, (s) => {
  const length = s.input.int('length', 'Length', 14, { min: 1, max: 2000 });
  const source = s.input.source('source', 'Source', 'close');
  s.pane();
  s.warmup(length * 7);
  s.plot('rsi', 'RSI', s.run(new RSI(length), source), '#7e57c2');
  s.level(70);
  s.level(50);
  s.level(30);
});

export const rvgi = script({ type: 'rvgi', name: 'Relative Vigor Index (RVGI)', short: 'RVGI' }, (s) => {
  const length = s.input.int('length', 'Length', 10, { min: 1, max: 2000 });
  s.pane({ format: 3 });
  const out = s.run(new RelativeVigorIndex(length));
  s.plot('rvgi', 'RVGI', s.pick(out, 'rvgi'), '#26a69a');
  s.plot('signal', 'Signal', s.pick(out, 'signal'), '#ef5350');
  s.level(0);
});

export const smi = script({ type: 'smi', name: 'Stochastic Momentum Index (SMI)', short: 'SMI' }, (s) => {
  const length = s.input.int('length', 'Length', 10, { min: 1, max: 2000 });
  const first = s.input.int('first', 'First smoothing', 3, { min: 1, max: 2000 });
  const second = s.input.int('second', 'Second smoothing', 3, { min: 1, max: 2000 });
  s.pane();
  s.warmup((length + first + second) * 4);
  s.plot('smi', 'SMI', s.run(new SMI({ interval: length, smooth1: first, smooth2: second })), '#2962ff');
  s.level(40);
  s.level(0);
  s.level(-40);
});

export const stc = script({ type: 'stc', name: 'Schaff Trend Cycle (STC)', short: 'STC' }, (s) => {
  const cycle = s.input.int('cycle', 'Cycle length', 10, { min: 2, max: 2000 });
  const fast = s.input.int('fast', 'Fast length', 23, { min: 1, max: 2000 });
  const slow = s.input.int('slow', 'Slow length', 50, { min: 1, max: 2000 });
  const source = s.input.source('source', 'Source', 'close');
  s.pane();
  s.warmup(slow * 6);
  s.plot('stc', 'STC', s.run(new STC({ cycleInterval: cycle, fastInterval: fast, slowInterval: slow }), source), '#2962ff');
  s.level(75);
  s.level(25);
});

export const stochastic = script({ type: 'stoch', name: 'Stochastic', short: 'Stoch' }, (s) => {
  const k = s.input.int('k', '%K length', 14, { min: 1, max: 2000 });
  const smoothK = s.input.int('smoothK', '%K smoothing', 1, { min: 1, max: 2000 });
  const d = s.input.int('d', '%D smoothing', 3, { min: 1, max: 2000 });
  s.pane();
  const out = s.run(new StochasticOscillator({ kPeriod: k, kSlowingPeriod: smoothK, dPeriod: d }));
  s.plot('k', '%K', s.pick(out, 'stochK'), '#2962ff');
  s.plot('d', '%D', s.pick(out, 'stochD'), '#ff6d00');
  s.level(80);
  s.level(50);
  s.level(20);
});

export const stochasticRsi = script({ type: 'stochrsi', name: 'Stochastic RSI', short: 'Stoch RSI' }, (s) => {
  const k = s.input.int('k', 'K', 3, { min: 1, max: 2000 });
  const d = s.input.int('d', 'D', 3, { min: 1, max: 2000 });
  const rsiLength = s.input.int('rsiLength', 'RSI length', 14, { min: 1, max: 2000 });
  const source = s.input.source('source', 'Source', 'close');
  s.pane();
  s.warmup(rsiLength * 7);
  // The library gives the raw stochastic of the RSI (0 to 1); K and D smooth it, as TradingView does.
  const raw = s.run(new StochasticRSI(rsiLength), source).map((v) => (v === null ? null : v * 100));
  const kLine = s.apply(new SMA(k), raw);
  s.plot('k', 'K', kLine, '#2962ff');
  s.plot('d', 'D', s.apply(new SMA(d), kLine), '#ff6d00');
  s.level(80);
  s.level(50);
  s.level(20);
});

export const trix = script({ type: 'trix', name: 'TRIX', short: 'TRIX' }, (s) => {
  const length = s.input.int('length', 'Length', 18, { min: 1, max: 2000 });
  const source = s.input.source('source', 'Source', 'close');
  s.pane({ format: 3 });
  s.warmup(length * 12);
  s.plot('trix', 'TRIX', s.run(new TRIX(length), source), '#ef5350');
  s.level(0);
});

export const tsi = script({ type: 'tsi', name: 'True Strength Index (TSI)', short: 'TSI' }, (s) => {
  const long = s.input.int('long', 'Long length', 25, { min: 1, max: 2000 });
  const short = s.input.int('short', 'Short length', 13, { min: 1, max: 2000 });
  const signal = s.input.int('signal', 'Signal length', 13, { min: 1, max: 2000 });
  const source = s.input.source('source', 'Source', 'close');
  s.pane();
  s.warmup((long + short) * 6);
  const tsi = s.run(new TSI({ longPeriod: long, shortPeriod: short }), source);
  s.plot('tsi', 'TSI', tsi, '#2962ff');
  s.plot('signal', 'Signal', s.apply(new EMA(signal), tsi), '#ef5350');
  s.level(0);
});

export const ultimateOscillator = script({ type: 'uo', name: 'Ultimate Oscillator', short: 'UO' }, (s) => {
  const fast = s.input.int('fast', 'Fast length', 7, { min: 1, max: 2000 });
  const middle = s.input.int('middle', 'Middle length', 14, { min: 1, max: 2000 });
  const slow = s.input.int('slow', 'Slow length', 28, { min: 1, max: 2000 });
  s.pane();
  const out = s.run(new UltimateOscillator({ shortPeriod: fast, mediumPeriod: middle, longPeriod: slow }));
  s.plot('uo', 'UO', out, '#ef5350');
  s.level(70);
  s.level(30);
});

export const wavetrend = script({ type: 'wt', name: 'WaveTrend', short: 'WT' }, (s) => {
  const channel = s.input.int('channel', 'Channel length', 10, { min: 1, max: 2000 });
  const average = s.input.int('average', 'Average length', 21, { min: 1, max: 2000 });
  const smooth = s.input.int('smooth', 'Signal length', 4, { min: 1, max: 2000 });
  s.pane();
  s.warmup((channel + average) * 6);
  const out = s.run(new WaveTrend({ channelInterval: channel, averageInterval: average, smoothingInterval: smooth }));
  s.plot('wt1', 'WT 1', s.pick(out, 'wt1'), '#26a69a');
  s.plot('wt2', 'WT 2', s.pick(out, 'wt2'), '#ef5350');
  s.level(60);
  s.level(0);
  s.level(-60);
});

export const williamsR = script({ type: 'willr', name: 'Williams %R', short: '%R' }, (s) => {
  const length = s.input.int('length', 'Length', 14, { min: 1, max: 2000 });
  s.pane();
  s.plot('r', '%R', s.run(new WilliamsR(length)), '#7e57c2');
  s.level(-20);
  s.level(-50);
  s.level(-80);
});
