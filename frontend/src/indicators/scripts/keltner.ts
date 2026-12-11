import { KeltnerChannels } from 'trading-signals';
import { script } from '../script';

export default script({ type: 'kc', name: 'Keltner Channels (KC)', short: 'KC' }, (s) => {
  const length = s.input.int('length', 'EMA length', 20, { min: 1, max: 2000 });
  const atrLength = s.input.int('atrLength', 'ATR length', 10, { min: 1, max: 2000 });
  const multiplier = s.input.float('multiplier', 'Multiplier', 2, { min: 0.1, max: 50, step: 0.1 });
  s.warmup(Math.max(length, atrLength) * 4);
  const bands = s.run(new KeltnerChannels({ emaInterval: length, atrInterval: atrLength, multiplier }));
  s.plot('upper', 'Upper', s.pick(bands, 'upper'), '#2196f3');
  s.plot('middle', 'Basis', s.pick(bands, 'middle'), '#2196f3');
  s.plot('lower', 'Lower', s.pick(bands, 'lower'), '#2196f3');
});
