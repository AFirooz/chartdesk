import { BollingerBands } from 'trading-signals';
import { script } from '../script';

export default script({ type: 'bb', name: 'Bollinger Bands (BB)', short: 'BB' }, (s) => {
  const length = s.input.int('length', 'Length', 20, { min: 1, max: 2000 });
  const multiplier = s.input.float('multiplier', 'Standard deviations', 2, { min: 0.1, max: 50, step: 0.1 });
  const source = s.input.source('source', 'Source', 'close');
  const bands = s.run(new BollingerBands(length, multiplier), source);
  s.plot('upper', 'Upper', s.pick(bands, 'upper'), '#2196f3');
  s.plot('middle', 'Basis', s.pick(bands, 'middle'), '#ff6d00');
  s.plot('lower', 'Lower', s.pick(bands, 'lower'), '#2196f3');
});
