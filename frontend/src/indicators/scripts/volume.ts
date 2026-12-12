// Volume and money flow, each in its own pane under the price chart.
// One `export const` per indicator; `index.ts` loads every export of every file here.

import {
  AD,
  ADOSC,
  CMF,
  EMA,
  EMV,
  ForceIndex,
  KVO,
  MFI,
  NVI,
  OBV,
  PVI,
  PVO,
  PVT,
  RVOL,
  VROC,
  WAD,
} from 'trading-signals';
import { BLUE, GREEN, RED, script } from '../script';

export const accumulationDistribution = script({ type: 'ad', name: 'Accumulation/Distribution', short: 'A/D' }, (s) => {
  s.pane({ format: 'compact' });
  // Counted from the first loaded bar: the line's shape holds as history loads, its level shifts.
  s.plot('ad', 'A/D', s.run(new AD()), '#7e57c2');
});

export const chaikinMoneyFlow = script({ type: 'cmf', name: 'Chaikin Money Flow (CMF)', short: 'CMF' }, (s) => {
  const length = s.input.int('length', 'Length', 20);
  s.pane();
  s.plot('cmf', 'CMF', s.run(new CMF(length)), GREEN);
  s.level(0);
});

export const chaikinOscillator = script({ type: 'adosc', name: 'Chaikin Oscillator', short: 'Chaikin Osc' }, (s) => {
  const fast = s.input.int('fast', 'Fast length', 3);
  const slow = s.input.int('slow', 'Slow length', 10);
  s.pane({ format: 'compact' });
  s.warmup(slow * 6);
  s.plot('adosc', 'Chaikin Osc', s.run(new ADOSC({ fastPeriod: fast, slowPeriod: slow })), RED);
  s.level(0);
});

export const easeOfMovement = script({ type: 'emv', name: 'Ease of Movement (EOM)', short: 'EOM' }, (s) => {
  const length = s.input.int('length', 'Length', 14);
  s.pane({ format: 'compact' });
  s.plot('emv', 'EOM', s.run(new EMV(length)), GREEN);
  s.level(0);
});

export const forceIndex = script({ type: 'fi', name: 'Elder Force Index', short: 'EFI' }, (s) => {
  const length = s.input.int('length', 'Length', 13);
  s.pane({ format: 'compact' });
  s.warmup(length * 6);
  s.plot('fi', 'EFI', s.run(new ForceIndex(length)), RED);
  s.level(0);
});

export const klinger = script({ type: 'kvo', name: 'Klinger Volume Oscillator (KVO)', short: 'KVO' }, (s) => {
  const fast = s.input.int('fast', 'Fast length', 34);
  const slow = s.input.int('slow', 'Slow length', 55);
  const signal = s.input.int('signal', 'Signal length', 13);
  s.pane({ format: 'compact' });
  s.warmup(slow * 6);
  const kvo = s.run(new KVO(fast, slow));
  s.plot('kvo', 'KVO', kvo, BLUE);
  s.plot('signal', 'Signal', s.apply(new EMA(signal), kvo), GREEN);
  s.level(0);
});

export const mfi = script({ type: 'mfi', name: 'Money Flow Index (MFI)', short: 'MFI' }, (s) => {
  const length = s.input.int('length', 'Length', 14);
  s.pane();
  s.plot('mfi', 'MFI', s.run(new MFI(length)), '#7e57c2');
  s.level(80);
  s.level(50);
  s.level(20);
});

export const nvi = script({ type: 'nvi', name: 'Negative Volume Index (NVI)', short: 'NVI' }, (s) => {
  s.pane();
  // Starts at 1,000 on the first loaded bar.
  s.plot('nvi', 'NVI', s.run(new NVI()), BLUE);
});

export const obv = script({ type: 'obv', name: 'On Balance Volume (OBV)', short: 'OBV' }, (s) => {
  s.pane({ format: 'compact' });
  // Counted from the first loaded bar: the line's shape holds as history loads, its level shifts.
  s.plot('obv', 'OBV', s.run(new OBV(2)), BLUE);
});

export const pvi = script({ type: 'pvi', name: 'Positive Volume Index (PVI)', short: 'PVI' }, (s) => {
  s.pane();
  // Starts at 1,000 on the first loaded bar.
  s.plot('pvi', 'PVI', s.run(new PVI()), BLUE);
});

export const pvo = script({ type: 'pvo', name: 'Percentage Volume Oscillator (PVO)', short: 'PVO' }, (s) => {
  const fast = s.input.int('fast', 'Fast length', 12);
  const slow = s.input.int('slow', 'Slow length', 26);
  s.pane();
  s.warmup(slow * 6);
  s.plot('pvo', 'PVO', s.run(new PVO({ fastPeriod: fast, slowPeriod: slow })), GREEN);
  s.level(0);
});

export const pvt = script({ type: 'pvt', name: 'Price Volume Trend (PVT)', short: 'PVT' }, (s) => {
  s.pane({ format: 'compact' });
  // Counted from the first loaded bar: the line's shape holds as history loads, its level shifts.
  s.plot('pvt', 'PVT', s.run(new PVT()), BLUE);
});

export const relativeVolume = script({ type: 'rvol', name: 'Relative Volume (RVOL)', short: 'RVOL' }, (s) => {
  const length = s.input.int('length', 'Length', 20);
  s.pane();
  s.plot('rvol', 'RVOL', s.run(new RVOL(length)), BLUE);
  s.level(1);
});

// The bars' own volume, coloured by the bar's direction. No library indicator: nothing to compute.
export const volume = script({ type: 'volume', name: 'Volume', short: 'Vol' }, (s) => {
  s.pane({ format: 'compact' });
  const up = s.bars.map((bar) => (bar.close >= bar.open ? bar.volume : null));
  const down = s.bars.map((bar) => (bar.close < bar.open ? bar.volume : null));
  s.histogram('up', 'Up', up, GREEN);
  s.histogram('down', 'Down', down, RED);
});

export const volumeRoc = script({ type: 'vroc', name: 'Volume Rate of Change (VROC)', short: 'VROC' }, (s) => {
  const length = s.input.int('length', 'Length', 14);
  s.pane();
  s.plot('vroc', 'VROC', s.run(new VROC(length)), BLUE);
  s.level(0);
});

export const williamsAd = script({ type: 'wad', name: 'Williams Accumulation/Distribution', short: 'WAD' }, (s) => {
  s.pane({ format: 'price' });
  // Counted from the first loaded bar: the line's shape holds as history loads, its level shifts.
  s.plot('wad', 'WAD', s.run(new WAD()), BLUE);
});
