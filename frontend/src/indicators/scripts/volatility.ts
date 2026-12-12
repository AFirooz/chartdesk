// Volatility and spread, each in its own pane under the price chart.
// One `export const` per indicator; `index.ts` loads every export of every file here.

import {
  ATR,
  BollingerBands,
  BollingerBandsWidth,
  CVI,
  GAPO,
  IQR,
  MAD,
  MassIndex,
  NATR,
  PercentB,
  RelativeVolatilityIndex,
  RogersSatchellVolatility,
  TR,
  TTMSqueeze,
  UlcerIndex,
  WaddahAttarExplosion,
  ZScore,
} from 'trading-signals';
import { BLUE, GREEN, RED, script } from '../script';

export const atr = script({ type: 'atr', name: 'Average True Range (ATR)', short: 'ATR' }, (s) => {
  const length = s.input.int('length', 'Length', 14);
  s.pane({ format: 'price' });
  s.warmup(length * 7);
  s.plot('atr', 'ATR', s.run(new ATR(length)), RED);
});

export const bollingerWidth = script({ type: 'bbw', name: 'Bollinger Bands Width (BBW)', short: 'BBW' }, (s) => {
  const length = s.input.int('length', 'Length', 20);
  const multiplier = s.input.float('multiplier', 'Standard deviations', 2, { min: 0.1, max: 50, step: 0.1 });
  const source = s.input.source('source', 'Source', 'close');
  s.pane({ format: 4 });
  s.plot('bbw', 'BBW', s.run(new BollingerBandsWidth(new BollingerBands(length, multiplier)), source), BLUE);
});

export const chaikinVolatility = script({ type: 'cvi', name: 'Chaikin Volatility', short: 'CV' }, (s) => {
  const length = s.input.int('length', 'Length', 10);
  s.pane();
  s.warmup(length * 6);
  s.plot('cvi', 'CV', s.run(new CVI(length)), BLUE);
  s.level(0);
});

export const gapo = script({ type: 'gapo', name: 'Gopalakrishnan Range Index (GAPO)', short: 'GAPO' }, (s) => {
  const length = s.input.int('length', 'Length', 14, { min: 2, max: 2000 });
  s.pane();
  s.plot('gapo', 'GAPO', s.run(new GAPO(length)), BLUE);
});

export const iqr = script({ type: 'iqr', name: 'Interquartile Range (IQR)', short: 'IQR' }, (s) => {
  const length = s.input.int('length', 'Length', 14, { min: 2, max: 2000 });
  const source = s.input.source('source', 'Source', 'close');
  s.pane({ format: 'price' });
  s.plot('iqr', 'IQR', s.run(new IQR(length), source), BLUE);
});

export const mad = script({ type: 'mad', name: 'Mean Absolute Deviation (MAD)', short: 'MAD' }, (s) => {
  const length = s.input.int('length', 'Length', 20);
  const source = s.input.source('source', 'Source', 'close');
  s.pane({ format: 'price' });
  s.plot('mad', 'MAD', s.run(new MAD(length), source), BLUE);
});

export const massIndex = script({ type: 'mi', name: 'Mass Index', short: 'MI' }, (s) => {
  const length = s.input.int('length', 'Length', 25);
  s.pane();
  s.warmup(length * 4);
  s.plot('mi', 'Mass Index', s.run(new MassIndex(length)), BLUE);
  s.level(27);
  s.level(26.5);
});

export const natr = script({ type: 'natr', name: 'Normalized Average True Range (NATR)', short: 'NATR' }, (s) => {
  const length = s.input.int('length', 'Length', 14);
  s.pane();
  s.warmup(length * 7);
  s.plot('natr', 'NATR', s.run(new NATR(length)), RED);
});

export const percentB = script({ type: 'pb', name: 'Bollinger Bands %B', short: '%B' }, (s) => {
  const length = s.input.int('length', 'Length', 20);
  const multiplier = s.input.float('multiplier', 'Standard deviations', 2, { min: 0.1, max: 50, step: 0.1 });
  const source = s.input.source('source', 'Source', 'close');
  s.pane();
  s.plot('pb', '%B', s.run(new PercentB({ interval: length, deviationMultiplier: multiplier }), source), GREEN);
  s.level(1);
  s.level(0);
});

export const relativeVolatilityIndex = script({ type: 'rvi', name: 'Relative Volatility Index (RVI)', short: 'RVI' }, (s) => {
  const length = s.input.int('length', 'Length', 14);
  const stddev = s.input.int('stddev', 'Standard deviation length', 10, { min: 2, max: 2000 });
  const source = s.input.source('source', 'Source', 'close');
  s.pane();
  s.warmup(length * 6);
  s.plot('rvi', 'RVI', s.run(new RelativeVolatilityIndex({ interval: length, stddevInterval: stddev }), source), '#7e57c2');
  s.level(80);
  s.level(50);
  s.level(20);
});

export const rogersSatchell = script({ type: 'rsv', name: 'Rogers-Satchell Volatility', short: 'RSV' }, (s) => {
  const length = s.input.int('length', 'Length', 14);
  s.pane({ format: 4 });
  s.plot('rsv', 'RSV', s.run(new RogersSatchellVolatility(length)), BLUE);
});

export const trueRange = script({ type: 'tr', name: 'True Range', short: 'TR' }, (s) => {
  s.pane({ format: 'price' });
  s.plot('tr', 'TR', s.run(new TR()), RED);
});

export const ttmSqueeze = script({ type: 'squeeze', name: 'TTM Squeeze', short: 'Squeeze' }, (s) => {
  const bbLength = s.input.int('bbLength', 'Bands length', 20, { min: 2, max: 2000 });
  const bbMultiplier = s.input.float('bbMultiplier', 'Bands multiplier', 2, { min: 0.1, max: 50, step: 0.1 });
  const kcLength = s.input.int('kcLength', 'Keltner length', 20, { min: 2, max: 2000 });
  const kcMultiplier = s.input.float('kcMultiplier', 'Keltner multiplier', 1.5, { min: 0.1, max: 50, step: 0.1 });
  s.pane({ format: 'price' });
  s.warmup(kcLength * 4);
  const out = s.run(new TTMSqueeze({ bbInterval: bbLength, bbMultiplier, kcInterval: kcLength, kcMultiplier }));
  const momentum = s.pick(out, 'momentum');
  s.histogramBySign(momentum);
});

export const ulcerIndex = script({ type: 'ui', name: 'Ulcer Index', short: 'UI' }, (s) => {
  const length = s.input.int('length', 'Length', 14);
  const source = s.input.source('source', 'Source', 'close');
  s.pane();
  s.plot('ui', 'Ulcer', s.run(new UlcerIndex(length), source), BLUE);
});

export const waddahAttar = script({ type: 'wae', name: 'Waddah Attar Explosion', short: 'WAE' }, (s) => {
  const sensitivity = s.input.int('sensitivity', 'Sensitivity', 150, { min: 1, max: 100000 });
  const fast = s.input.int('fast', 'Fast length', 20);
  const slow = s.input.int('slow', 'Slow length', 40);
  const bands = s.input.int('bands', 'Bands length', 20);
  const multiplier = s.input.float('multiplier', 'Bands multiplier', 2, { min: 0.1, max: 50, step: 0.1 });
  s.pane({ format: 'compact' });
  s.warmup(slow * 6);
  const out = s.run(new WaddahAttarExplosion({ sensitivity, shortInterval: fast, longInterval: slow, bandsInterval: bands, bandsMultiplier: multiplier }));
  const trend = s.pick(out, 'trend');
  s.histogramBySign(trend);
  s.plot('explosion', 'Explosion line', s.pick(out, 'explosion'), '#f7c948');
  s.plot('deadZone', 'Dead zone', s.pick(out, 'deadZone'), BLUE);
});

export const zscore = script({ type: 'zscore', name: 'Z-Score', short: 'Z' }, (s) => {
  const length = s.input.int('length', 'Length', 20, { min: 2, max: 2000 });
  const source = s.input.source('source', 'Source', 'close');
  s.pane();
  s.plot('z', 'Z-Score', s.run(new ZScore(length), source), BLUE);
  s.level(2);
  s.level(0);
  s.level(-2);
});
