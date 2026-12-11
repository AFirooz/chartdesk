import { Aroon } from 'trading-signals';
import { script } from '../script';

export default script({ type: 'aroon', name: 'Aroon', short: 'Aroon' }, (s) => {
  const length = s.input.int('length', 'Length', 14, { min: 1, max: 2000 });
  s.pane();
  const out = s.run(new Aroon(length));
  s.plot('up', 'Aroon up', s.pick(out, 'aroonUp'), '#ff6d00');
  s.plot('down', 'Aroon down', s.pick(out, 'aroonDown'), '#2962ff');
});
