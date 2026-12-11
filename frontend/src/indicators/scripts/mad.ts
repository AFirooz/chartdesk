import { MAD } from 'trading-signals';
import { script } from '../script';

export default script({ type: 'mad', name: 'Mean Absolute Deviation (MAD)', short: 'MAD' }, (s) => {
  const length = s.input.int('length', 'Length', 20, { min: 1, max: 2000 });
  const source = s.input.source('source', 'Source', 'close');
  s.pane({ format: 'price' });
  s.plot('mad', 'MAD', s.run(new MAD(length), source), '#2962ff');
});
