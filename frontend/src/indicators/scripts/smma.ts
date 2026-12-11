// Smoothed Moving Average (TradingView's ta.rma): seeded with the simple average
// of the first `length` values, then Wilder's smoothing. The library's WSMA.
// Same type, input and line keys as before F10.

import { WSMA } from 'trading-signals';
import { script } from '../script';

export default script({ type: 'smma', name: 'Smoothed Moving Average (SMMA)', short: 'SMMA' }, (s) => {
  const length = s.input.int('length', 'Length', 7, { min: 1, max: 2000 });
  const source = s.input.source('source', 'Source', 'close');
  s.warmup(length * 7); // the seed's weight is then under 0.1%
  s.plot('smma', 'SMMA', s.run(new WSMA(length), source), '#4caf50', 2);
});
