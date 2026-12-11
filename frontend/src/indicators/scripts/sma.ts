import { SMA } from 'trading-signals';
import { script } from '../script';

export default script({ type: 'sma', name: 'Simple Moving Average (SMA)', short: 'SMA' }, (s) => {
  const length = s.input.int('length', 'Length', 20, { min: 1, max: 2000 });
  const source = s.input.source('source', 'Source', 'close');
  s.plot('sma', 'SMA', s.run(new SMA(length), source), '#2962ff', 2);
});
