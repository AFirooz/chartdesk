import { REI } from 'trading-signals';
import { script } from '../script';

export default script({ type: 'rei', name: 'Range Expansion Index (REI)', short: 'REI' }, (s) => {
  const length = s.input.int('length', 'Length', 8, { min: 1, max: 2000 });
  s.pane();
  s.plot('rei', 'REI', s.run(new REI(length)), '#2962ff');
  s.level(60);
  s.level(0);
  s.level(-60);
});
