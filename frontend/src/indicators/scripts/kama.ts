import { KAMA } from 'trading-signals';
import { script } from '../script';

export default script({ type: 'kama', name: "Kaufman's Adaptive Moving Average (KAMA)", short: 'KAMA' }, (s) => {
  const length = s.input.int('length', 'Length', 10, { min: 2, max: 2000 });
  const source = s.input.source('source', 'Source', 'close');
  s.warmup(length * 4);
  s.plot('kama', 'KAMA', s.run(new KAMA(length), source), '#ff5722', 2);
});
