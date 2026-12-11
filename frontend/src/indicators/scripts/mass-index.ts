import { MassIndex } from 'trading-signals';
import { script } from '../script';

export default script({ type: 'mi', name: 'Mass Index', short: 'MI' }, (s) => {
  const length = s.input.int('length', 'Length', 25, { min: 1, max: 2000 });
  s.pane();
  s.warmup(length * 4);
  s.plot('mi', 'Mass Index', s.run(new MassIndex(length)), '#2962ff');
  s.level(27);
  s.level(26.5);
});
