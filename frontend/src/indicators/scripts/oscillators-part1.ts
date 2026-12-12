// Momentum oscillators, each in its own pane under the price chart.
// One `export const` per indicator; `index.ts` loads every export of every file here.

import {
  AC,
  AO,
  APO,
  BOP,
  CCI,
  CFO,
  CG,
  CMO,
  ConnorsRSI,
  CoppockCurve,
  DPO,
  DeMarker,
  DerivativeOscillator,
  DisparityIndex,
  EMA,
  ElderRay,
  FisherTransform,
  IBS,
  IMI,
  KST,
  LaguerreRSI,
  MACD,
  MOM,
  PGO,
  SMA,
} from 'trading-signals';
import { BLUE, GREEN, ORANGE, RED, script, type Values } from '../script';

/**
 * AO and AC are a short average less a long one, and the library takes the lengths in
 * that order only. With the fast length above the slow one the line is the same one
 * upside down, so it is computed the usual way round and turned over.
 */
function shortLessLong(fast: number, slow: number, run: (short: number, long: number) => Values): Values {
  if (fast <= slow) return run(fast, slow);
  return run(slow, fast).map((value) => (value === null ? null : -value));
}

export const acceleratorOscillator = script({ type: 'ac', name: 'Accelerator Oscillator', short: 'AC' }, (s) => {
  const fast = s.input.int('fast', 'Fast length', 5);
  const slow = s.input.int('slow', 'Slow length', 34);
  const signal = s.input.int('signal', 'Signal length', 5);
  s.pane({ format: 'price' });
  const ac = shortLessLong(fast, slow, (short, long) => s.run(new AC(short, long, signal)));
  s.histogram('up', 'Rising', s.when(ac, (x, i) => i > 0 && x >= (ac[i - 1] ?? x)), GREEN);
  s.histogram('down', 'Falling', s.when(ac, (x, i) => i > 0 && x < (ac[i - 1] ?? x)), RED);
});

export const apo = script({ type: 'apo', name: 'Absolute Price Oscillator (APO)', short: 'APO' }, (s) => {
  const fast = s.input.int('fast', 'Fast length', 12);
  const slow = s.input.int('slow', 'Slow length', 26);
  const source = s.input.source('source', 'Source', 'close');
  s.pane({ format: 'price' });
  s.warmup(slow * 6);
  s.plot('apo', 'APO', s.run(new APO({ fastPeriod: fast, slowPeriod: slow }), source), BLUE);
  s.level(0);
});

export const awesomeOscillator = script({ type: 'ao', name: 'Awesome Oscillator', short: 'AO' }, (s) => {
  const fast = s.input.int('fast', 'Fast length', 5);
  const slow = s.input.int('slow', 'Slow length', 34);
  s.pane({ format: 'price' });
  const ao = shortLessLong(fast, slow, (short, long) => s.run(new AO(short, long)));
  s.histogram('up', 'Rising', s.when(ao, (x, i) => i > 0 && x >= (ao[i - 1] ?? x)), GREEN);
  s.histogram('down', 'Falling', s.when(ao, (x, i) => i > 0 && x < (ao[i - 1] ?? x)), RED);
});

export const balanceOfPower = script({ type: 'bop', name: 'Balance of Power', short: 'BOP' }, (s) => {
  s.pane();
  s.plot('bop', 'BOP', s.run(new BOP()), RED);
  s.level(0);
});

export const cci = script({ type: 'cci', name: 'Commodity Channel Index (CCI)', short: 'CCI' }, (s) => {
  const length = s.input.int('length', 'Length', 20);
  s.pane();
  s.plot('cci', 'CCI', s.run(new CCI(length)), BLUE);
  s.level(100);
  s.level(0);
  s.level(-100);
});

export const centerOfGravity = script({ type: 'cg', name: 'Center of Gravity', short: 'COG' }, (s) => {
  const length = s.input.int('length', 'Length', 10);
  const source = s.input.source('source', 'Source', 'close');
  s.pane({ format: 3 });
  s.plot('cg', 'COG', s.run(new CG(length, 3), source), BLUE);
});

export const cfo = script({ type: 'cfo', name: 'Chande Forecast Oscillator (CFO)', short: 'CFO' }, (s) => {
  const length = s.input.int('length', 'Length', 14, { min: 2, max: 2000 });
  const source = s.input.source('source', 'Source', 'close');
  s.pane();
  s.plot('cfo', 'CFO', s.run(new CFO(length), source), BLUE);
  s.level(0);
});

export const cmo = script({ type: 'cmo', name: 'Chande Momentum Oscillator (CMO)', short: 'CMO' }, (s) => {
  const length = s.input.int('length', 'Length', 9);
  const source = s.input.source('source', 'Source', 'close');
  s.pane();
  s.plot('cmo', 'CMO', s.run(new CMO(length), source), BLUE);
  s.level(50);
  s.level(0);
  s.level(-50);
});

export const connorsRsi = script({ type: 'crsi', name: 'Connors RSI', short: 'CRSI' }, (s) => {
  const rsiLength = s.input.int('rsiLength', 'RSI length', 3);
  const streak = s.input.int('streak', 'Up/down length', 2);
  const rank = s.input.int('rank', 'ROC length', 100);
  const source = s.input.source('source', 'Source', 'close');
  s.pane();
  const out = s.run(new ConnorsRSI({ rsiInterval: rsiLength, streakRsiInterval: streak, percentRankInterval: rank }), source);
  s.plot('crsi', 'CRSI', out, BLUE);
  s.level(70);
  s.level(30);
});

export const coppock = script({ type: 'coppock', name: 'Coppock Curve', short: 'Coppock' }, (s) => {
  const wma = s.input.int('wma', 'WMA length', 10);
  const longRoc = s.input.int('longRoc', 'Long ROC length', 14);
  const shortRoc = s.input.int('shortRoc', 'Short ROC length', 11);
  const source = s.input.source('source', 'Source', 'close');
  s.pane();
  const out = s.run(new CoppockCurve({ longRocInterval: longRoc, shortRocInterval: shortRoc, wmaInterval: wma }), source);
  s.plot('coppock', 'Coppock', out, BLUE);
  s.level(0);
});

export const demarker = script({ type: 'dem', name: 'DeMarker', short: 'DeM' }, (s) => {
  const length = s.input.int('length', 'Length', 14);
  s.pane();
  s.plot('dem', 'DeMarker', s.run(new DeMarker({ interval: length })), BLUE);
  s.level(0.7);
  s.level(0.3);
});

export const derivativeOscillator = script({ type: 'dosc', name: 'Derivative Oscillator', short: 'DOsc' }, (s) => {
  const rsiLength = s.input.int('rsiLength', 'RSI length', 14);
  const ema1 = s.input.int('ema1', 'First smoothing', 5);
  const ema2 = s.input.int('ema2', 'Second smoothing', 3);
  const sma = s.input.int('sma', 'Signal length', 9);
  const source = s.input.source('source', 'Source', 'close');
  s.pane();
  s.warmup(rsiLength * 7);
  const out = s.run(new DerivativeOscillator({ rsiInterval: rsiLength, ema1Interval: ema1, ema2Interval: ema2, smaInterval: sma }), source);
  s.histogramBySign(out);
});

export const disparityIndex = script({ type: 'di', name: 'Disparity Index', short: 'DI' }, (s) => {
  const length = s.input.int('length', 'Length', 14);
  const source = s.input.source('source', 'Source', 'close');
  s.pane();
  s.plot('di', 'Disparity', s.run(new DisparityIndex(length), source), BLUE);
  s.level(0);
});

export const dpo = script({ type: 'dpo', name: 'Detrended Price Oscillator (DPO)', short: 'DPO' }, (s) => {
  const length = s.input.int('length', 'Length', 21);
  const source = s.input.source('source', 'Source', 'close');
  s.pane({ format: 'price' });
  s.plot('dpo', 'DPO', s.run(new DPO(length), source), BLUE);
  s.level(0);
});

export const elderRay = script({ type: 'eri', name: 'Elder Ray Index', short: 'ERI' }, (s) => {
  const length = s.input.int('length', 'Length', 13);
  s.pane({ format: 'price' });
  s.warmup(length * 6);
  const out = s.run(new ElderRay(length));
  s.plot('bull', 'Bull power', s.pick(out, 'bullPower'), GREEN);
  s.plot('bear', 'Bear power', s.pick(out, 'bearPower'), RED);
  s.level(0);
});

export const fisherTransform = script({ type: 'fisher', name: 'Fisher Transform', short: 'Fisher' }, (s) => {
  const length = s.input.int('length', 'Length', 9);
  s.pane();
  const fisher = s.run(new FisherTransform(length));
  s.plot('fisher', 'Fisher', fisher, BLUE);
  s.plot('trigger', 'Trigger', s.shift(fisher, 1).slice(0, fisher.length), ORANGE);
  s.level(1.5);
  s.level(0.75);
  s.level(0);
  s.level(-0.75);
  s.level(-1.5);
});

export const ibs = script({ type: 'ibs', name: 'Internal Bar Strength (IBS)', short: 'IBS' }, (s) => {
  s.pane();
  s.plot('ibs', 'IBS', s.run(new IBS()), BLUE);
  s.level(0.8);
  s.level(0.2);
});

export const imi = script({ type: 'imi', name: 'Intraday Momentum Index (IMI)', short: 'IMI' }, (s) => {
  const length = s.input.int('length', 'Length', 14);
  s.pane();
  s.plot('imi', 'IMI', s.run(new IMI(length)), BLUE);
  s.level(70);
  s.level(30);
});

export const kst = script({ type: 'kst', name: 'Know Sure Thing (KST)', short: 'KST' }, (s) => {
  const roc1 = s.input.int('roc1', 'ROC length 1', 10);
  const roc2 = s.input.int('roc2', 'ROC length 2', 15);
  const roc3 = s.input.int('roc3', 'ROC length 3', 20);
  const roc4 = s.input.int('roc4', 'ROC length 4', 30);
  const sma1 = s.input.int('sma1', 'SMA length 1', 10);
  const sma2 = s.input.int('sma2', 'SMA length 2', 10);
  const sma3 = s.input.int('sma3', 'SMA length 3', 10);
  const sma4 = s.input.int('sma4', 'SMA length 4', 15);
  const signal = s.input.int('signal', 'Signal length', 9);
  const source = s.input.source('source', 'Source', 'close');
  s.pane();
  const kst = s.run(new KST({ roc1, roc2, roc3, roc4, sma1, sma2, sma3, sma4 }), source);
  s.plot('kst', 'KST', kst, GREEN);
  s.plot('signal', 'Signal', s.apply(new SMA(signal), kst), RED);
  s.level(0);
});

export const laguerreRsi = script({ type: 'lrsi', name: 'Laguerre RSI', short: 'LRSI' }, (s) => {
  const gamma = s.input.float('gamma', 'Gamma', 0.5, { min: 0.01, max: 0.99, step: 0.01 });
  const source = s.input.source('source', 'Source', 'close');
  s.pane();
  s.warmup(50);
  s.plot('lrsi', 'Laguerre RSI', s.run(new LaguerreRSI({ gamma }), source), BLUE);
  s.level(0.8);
  s.level(0.2);
});

export const macd = script({ type: 'macd', name: 'Moving Average Convergence Divergence (MACD)', short: 'MACD' }, (s) => {
  const fast = s.input.int('fast', 'Fast length', 12);
  const slow = s.input.int('slow', 'Slow length', 26);
  const signal = s.input.int('signal', 'Signal length', 9);
  const source = s.input.source('source', 'Source', 'close');
  s.pane({ format: 'price' });
  s.warmup(Math.max(fast, slow, signal) * 6);
  const out = s.run(new MACD(new EMA(fast), new EMA(slow), new EMA(signal)), source);
  const histogram = s.pick(out, 'histogram');
  s.histogramBySign(histogram);
  s.plot('macd', 'MACD', s.pick(out, 'macd'), BLUE);
  s.plot('signal', 'Signal', s.pick(out, 'signal'), ORANGE);
});

export const momentum = script({ type: 'mom', name: 'Momentum', short: 'Mom', alsoKnownAs: ['MOM', 'MTM'] }, (s) => {
  const length = s.input.int('length', 'Length', 10);
  const source = s.input.source('source', 'Source', 'close');
  s.pane({ format: 'price' });
  s.plot('mom', 'Momentum', s.run(new MOM(length), source), BLUE);
  s.level(0);
});

export const pgo = script({ type: 'pgo', name: 'Pretty Good Oscillator (PGO)', short: 'PGO' }, (s) => {
  const length = s.input.int('length', 'Length', 14);
  s.pane();
  s.warmup(length * 6);
  s.plot('pgo', 'PGO', s.run(new PGO({ interval: length })), BLUE);
  s.level(3);
  s.level(0);
  s.level(-3);
});
