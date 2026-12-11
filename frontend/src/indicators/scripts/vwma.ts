// Weighted by each bar's volume, over its close.

import { VWMA } from 'trading-signals';
import { script } from '../script';

export default script({ type: 'vwma', name: 'Volume Weighted Moving Average (VWMA)', short: 'VWMA' }, (s) => {
  const length = s.input.int('length', 'Length', 20, { min: 1, max: 2000 });
  s.plot('vwma', 'VWMA', s.run(new VWMA(length)), '#5c6bc0', 2);
});
