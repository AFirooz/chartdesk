import { WilliamsR } from 'trading-signals';
import { script } from '../script';

export default script({ type: 'willr', name: 'Williams %R', short: '%R' }, (s) => {
  const length = s.input.int('length', 'Length', 14, { min: 1, max: 2000 });
  s.pane();
  s.plot('r', '%R', s.run(new WilliamsR(length)), '#7e57c2');
  s.level(-20);
  s.level(-50);
  s.level(-80);
});
