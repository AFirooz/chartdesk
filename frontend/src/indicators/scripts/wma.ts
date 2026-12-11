import { WMA } from 'trading-signals';
import { script } from '../script';

export default script({ type: 'wma', name: 'Weighted Moving Average (WMA)', short: 'WMA' }, (s) => {
  const length = s.input.int('length', 'Length', 20, { min: 1, max: 2000 });
  const source = s.input.source('source', 'Source', 'close');
  s.plot('wma', 'WMA', s.run(new WMA(length), source), '#00bcd4', 2);
});
