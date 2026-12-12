// Trend strength and direction, each in its own pane under the price chart.
// One `export const` per indicator; `index.ts` loads every export of every file here.

import { ADX, ADXR, Aroon, CHOP, DX, ER, RandomWalkIndex, VHF, VortexIndicator } from 'trading-signals';
import { BLUE, GREEN, ORANGE, RED, script } from '../script';

export const adx = script({ type: 'adx', name: 'Average Directional Index (ADX)', short: 'ADX' }, (s) => {
  const length = s.input.int('length', 'Length', 14);
  s.pane();
  s.warmup(length * 8);
  s.plot('adx', 'ADX', s.run(new ADX(length)), RED);
});

export const adxr = script({ type: 'adxr', name: 'Average Directional Movement Rating (ADXR)', short: 'ADXR' }, (s) => {
  const length = s.input.int('length', 'Length', 14);
  s.pane();
  s.warmup(length * 9);
  s.plot('adxr', 'ADXR', s.run(new ADXR(length)), RED);
});

export const aroon = script({ type: 'aroon', name: 'Aroon', short: 'Aroon' }, (s) => {
  const length = s.input.int('length', 'Length', 14);
  s.pane();
  const out = s.run(new Aroon(length));
  s.plot('up', 'Aroon up', s.pick(out, 'aroonUp'), ORANGE);
  s.plot('down', 'Aroon down', s.pick(out, 'aroonDown'), BLUE);
});

export const choppiness = script({ type: 'chop', name: 'Choppiness Index (CHOP)', short: 'CHOP' }, (s) => {
  const length = s.input.int('length', 'Length', 14, { min: 2, max: 2000 });
  s.pane();
  s.plot('chop', 'CHOP', s.run(new CHOP(length)), BLUE);
  s.level(61.8);
  s.level(38.2);
});

export const dx = script({ type: 'dx', name: 'Directional Movement Index (DX)', short: 'DX' }, (s) => {
  const length = s.input.int('length', 'Length', 14);
  s.pane();
  s.warmup(length * 7);
  s.plot('dx', 'DX', s.run(new DX(length)), RED);
});

export const efficiencyRatio = script({ type: 'er', name: 'Efficiency Ratio', short: 'ER' }, (s) => {
  const length = s.input.int('length', 'Length', 14);
  s.pane();
  s.plot('er', 'ER', s.run(new ER(length)), BLUE);
});

export const randomWalkIndex = script({ type: 'rwi', name: 'Random Walk Index', short: 'RWI' }, (s) => {
  const length = s.input.int('length', 'Length', 14, { min: 2, max: 2000 });
  s.pane();
  const out = s.run(new RandomWalkIndex(length));
  s.plot('high', 'RWI high', s.pick(out, 'high'), GREEN);
  s.plot('low', 'RWI low', s.pick(out, 'low'), RED);
  s.level(1);
});

export const vhf = script({ type: 'vhf', name: 'Vertical Horizontal Filter (VHF)', short: 'VHF' }, (s) => {
  const length = s.input.int('length', 'Length', 28, { min: 2, max: 2000 });
  const source = s.input.source('source', 'Source', 'close');
  s.pane();
  s.plot('vhf', 'VHF', s.run(new VHF(length), source), BLUE);
});

export const vortex = script({ type: 'vi', name: 'Vortex Indicator', short: 'VI' }, (s) => {
  const length = s.input.int('length', 'Length', 14);
  s.pane({ format: 3 });
  const out = s.run(new VortexIndicator(length));
  s.plot('plus', 'VI +', s.pick(out, 'plus'), BLUE);
  s.plot('minus', 'VI -', s.pick(out, 'minus'), RED);
  s.level(1);
});
