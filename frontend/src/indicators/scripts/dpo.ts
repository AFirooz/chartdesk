import { DPO } from 'trading-signals';
import { script } from '../script';

export default script({ type: 'dpo', name: 'Detrended Price Oscillator (DPO)', short: 'DPO' }, (s) => {
  const length = s.input.int('length', 'Length', 21, { min: 1, max: 2000 });
  const source = s.input.source('source', 'Source', 'close');
  s.pane({ format: 'price' });
  s.plot('dpo', 'DPO', s.run(new DPO(length), source), '#2962ff');
  s.level(0);
});
