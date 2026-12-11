// Seeded with the first value, not an SMA: the first bars after the warm-up can differ slightly from TradingView.

import { EMA } from 'trading-signals';
import { script } from '../script';

export default script({ type: 'ema', name: 'Exponential Moving Average (EMA)', short: 'EMA' }, (s) => {
  const length = s.input.int('length', 'Length', 20, { min: 1, max: 2000 });
  const source = s.input.source('source', 'Source', 'close');
  s.warmup(length * 4);
  s.plot('ema', 'EMA', s.run(new EMA(length), source), '#ff9800', 2);
});
