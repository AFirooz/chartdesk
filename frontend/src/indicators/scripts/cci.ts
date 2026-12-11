import { CCI } from 'trading-signals';
import { script } from '../script';

export default script({ type: 'cci', name: 'Commodity Channel Index (CCI)', short: 'CCI' }, (s) => {
  const length = s.input.int('length', 'Length', 20, { min: 1, max: 2000 });
  s.pane();
  s.plot('cci', 'CCI', s.run(new CCI(length)), '#2962ff');
  s.level(100);
  s.level(0);
  s.level(-100);
});
