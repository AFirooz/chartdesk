import { TRIX } from 'trading-signals';
import { script } from '../script';

export default script({ type: 'trix', name: 'TRIX', short: 'TRIX' }, (s) => {
  const length = s.input.int('length', 'Length', 18, { min: 1, max: 2000 });
  const source = s.input.source('source', 'Source', 'close');
  s.pane({ format: 3 });
  s.warmup(length * 12);
  s.plot('trix', 'TRIX', s.run(new TRIX(length), source), '#ef5350');
  s.level(0);
});
