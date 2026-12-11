import { Qstick } from 'trading-signals';
import { script } from '../script';

export default script({ type: 'qstick', name: 'Qstick', short: 'Qstick' }, (s) => {
  const length = s.input.int('length', 'Length', 8, { min: 1, max: 2000 });
  s.pane({ format: 'price' });
  s.plot('qstick', 'Qstick', s.run(new Qstick(length)), '#2962ff');
  s.level(0);
});
