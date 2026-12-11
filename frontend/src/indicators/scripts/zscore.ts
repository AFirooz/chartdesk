import { ZScore } from 'trading-signals';
import { script } from '../script';

export default script({ type: 'zscore', name: 'Z-Score', short: 'Z' }, (s) => {
  const length = s.input.int('length', 'Length', 20, { min: 2, max: 2000 });
  const source = s.input.source('source', 'Source', 'close');
  s.pane();
  s.plot('z', 'Z-Score', s.run(new ZScore(length), source), '#2962ff');
  s.level(2);
  s.level(0);
  s.level(-2);
});
