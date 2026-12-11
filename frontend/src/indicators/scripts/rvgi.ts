import { RelativeVigorIndex } from 'trading-signals';
import { script } from '../script';

export default script({ type: 'rvgi', name: 'Relative Vigor Index (RVGI)', short: 'RVGI' }, (s) => {
  const length = s.input.int('length', 'Length', 10, { min: 1, max: 2000 });
  s.pane({ format: 3 });
  const out = s.run(new RelativeVigorIndex(length));
  s.plot('rvgi', 'RVGI', s.pick(out, 'rvgi'), '#26a69a');
  s.plot('signal', 'Signal', s.pick(out, 'signal'), '#ef5350');
  s.level(0);
});
