// Wilder's average seeded with the first value; SMMA is the same average seeded with an SMA.

import { RMA } from 'trading-signals';
import { script } from '../script';

export default script({ type: 'rma', name: 'Running Moving Average (RMA)', short: 'RMA' }, (s) => {
  const length = s.input.int('length', 'Length', 14, { min: 1, max: 2000 });
  const source = s.input.source('source', 'Source', 'close');
  s.warmup(length * 7);
  s.plot('rma', 'RMA', s.run(new RMA(length), source), '#8bc34a', 2);
});
