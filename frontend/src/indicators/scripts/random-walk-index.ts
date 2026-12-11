import { RandomWalkIndex } from 'trading-signals';
import { script } from '../script';

export default script({ type: 'rwi', name: 'Random Walk Index', short: 'RWI' }, (s) => {
  const length = s.input.int('length', 'Length', 14, { min: 2, max: 2000 });
  s.pane();
  const out = s.run(new RandomWalkIndex(length));
  s.plot('high', 'RWI high', s.pick(out, 'high'), '#26a69a');
  s.plot('low', 'RWI low', s.pick(out, 'low'), '#ef5350');
  s.level(1);
});
