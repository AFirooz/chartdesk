import { CHOP } from 'trading-signals';
import { script } from '../script';

export default script({ type: 'chop', name: 'Choppiness Index (CHOP)', short: 'CHOP' }, (s) => {
  const length = s.input.int('length', 'Length', 14, { min: 2, max: 2000 });
  s.pane();
  s.plot('chop', 'CHOP', s.run(new CHOP(length)), '#2962ff');
  s.level(61.8);
  s.level(38.2);
});
