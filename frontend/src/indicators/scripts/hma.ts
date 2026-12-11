import { HMA } from 'trading-signals';
import { script } from '../script';

export default script({ type: 'hma', name: 'Hull Moving Average (HMA)', short: 'HMA' }, (s) => {
  const length = s.input.int('length', 'Length', 20, { min: 2, max: 2000 });
  const source = s.input.source('source', 'Source', 'close');
  s.plot('hma', 'HMA', s.run(new HMA(length), source), '#ffeb3b', 2);
});
