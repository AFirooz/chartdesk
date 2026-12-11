import { SMA15 } from 'trading-signals';
import { script } from '../script';

export default script({ type: 'sma15', name: "Spencer's 15-Point Moving Average", short: 'SMA15' }, (s) => {
  const source = s.input.source('source', 'Source', 'close');
  s.plot('sma15', 'SMA15', s.run(new SMA15(15), source), '#90a4ae', 2);
});
