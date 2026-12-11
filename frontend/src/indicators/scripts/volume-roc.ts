import { VROC } from 'trading-signals';
import { script } from '../script';

export default script({ type: 'vroc', name: 'Volume Rate of Change (VROC)', short: 'VROC' }, (s) => {
  const length = s.input.int('length', 'Length', 14, { min: 1, max: 2000 });
  s.pane();
  s.plot('vroc', 'VROC', s.run(new VROC(length)), '#2962ff');
  s.level(0);
});
