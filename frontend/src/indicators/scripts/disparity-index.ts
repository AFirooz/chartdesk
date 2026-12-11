import { DisparityIndex } from 'trading-signals';
import { script } from '../script';

export default script({ type: 'di', name: 'Disparity Index', short: 'DI' }, (s) => {
  const length = s.input.int('length', 'Length', 14, { min: 1, max: 2000 });
  const source = s.input.source('source', 'Source', 'close');
  s.pane();
  s.plot('di', 'Disparity', s.run(new DisparityIndex(length), source), '#2962ff');
  s.level(0);
});
