import { VortexIndicator } from 'trading-signals';
import { script } from '../script';

export default script({ type: 'vi', name: 'Vortex Indicator', short: 'VI' }, (s) => {
  const length = s.input.int('length', 'Length', 14, { min: 1, max: 2000 });
  s.pane({ format: 3 });
  const out = s.run(new VortexIndicator(length));
  s.plot('plus', 'VI +', s.pick(out, 'plus'), '#2962ff');
  s.plot('minus', 'VI -', s.pick(out, 'minus'), '#ef5350');
  s.level(1);
});
