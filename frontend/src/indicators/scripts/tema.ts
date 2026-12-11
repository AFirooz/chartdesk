import { TEMA } from 'trading-signals';
import { script } from '../script';

export default script({ type: 'tema', name: 'Triple Exponential Moving Average (TEMA)', short: 'TEMA' }, (s) => {
  const length = s.input.int('length', 'Length', 20, { min: 1, max: 2000 });
  const source = s.input.source('source', 'Source', 'close');
  s.warmup(length * 8);
  s.plot('tema', 'TEMA', s.run(new TEMA(length), source), '#9c27b0', 2);
});
