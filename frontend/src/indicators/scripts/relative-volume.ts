import { RVOL } from 'trading-signals';
import { script } from '../script';

export default script({ type: 'rvol', name: 'Relative Volume (RVOL)', short: 'RVOL' }, (s) => {
  const length = s.input.int('length', 'Length', 20, { min: 1, max: 2000 });
  s.pane();
  s.plot('rvol', 'RVOL', s.run(new RVOL(length)), '#2962ff');
  s.level(1);
});
