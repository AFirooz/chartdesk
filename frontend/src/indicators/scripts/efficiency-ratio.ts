import { ER } from 'trading-signals';
import { script } from '../script';

export default script({ type: 'er', name: 'Efficiency Ratio', short: 'ER' }, (s) => {
  const length = s.input.int('length', 'Length', 14, { min: 1, max: 2000 });
  s.pane();
  s.plot('er', 'ER', s.run(new ER(length)), '#2962ff');
});
