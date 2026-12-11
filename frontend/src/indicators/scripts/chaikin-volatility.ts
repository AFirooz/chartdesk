import { CVI } from 'trading-signals';
import { script } from '../script';

export default script({ type: 'cvi', name: 'Chaikin Volatility', short: 'CV' }, (s) => {
  const length = s.input.int('length', 'Length', 10, { min: 1, max: 2000 });
  s.pane();
  s.warmup(length * 6);
  s.plot('cvi', 'CV', s.run(new CVI(length)), '#2962ff');
  s.level(0);
});
