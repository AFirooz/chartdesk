import { ZLEMA } from 'trading-signals';
import { script } from '../script';

export default script({ type: 'zlema', name: 'Zero Lag Exponential Moving Average (ZLEMA)', short: 'ZLEMA' }, (s) => {
  const length = s.input.int('length', 'Length', 20, { min: 2, max: 2000 });
  const source = s.input.source('source', 'Source', 'close');
  s.warmup(length * 4);
  s.plot('zlema', 'ZLEMA', s.run(new ZLEMA(length), source), '#03a9f4', 2);
});
