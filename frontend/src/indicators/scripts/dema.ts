import { DEMA } from 'trading-signals';
import { script } from '../script';

export default script({ type: 'dema', name: 'Double Exponential Moving Average (DEMA)', short: 'DEMA' }, (s) => {
  const length = s.input.int('length', 'Length', 20, { min: 1, max: 2000 });
  const source = s.input.source('source', 'Source', 'close');
  s.warmup(length * 6);
  s.plot('dema', 'DEMA', s.run(new DEMA(length), source), '#e91e63', 2);
});
