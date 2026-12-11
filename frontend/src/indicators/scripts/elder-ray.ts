import { ElderRay } from 'trading-signals';
import { script } from '../script';

export default script({ type: 'eri', name: 'Elder Ray Index', short: 'ERI' }, (s) => {
  const length = s.input.int('length', 'Length', 13, { min: 1, max: 2000 });
  s.pane({ format: 'price' });
  s.warmup(length * 6);
  const out = s.run(new ElderRay(length));
  s.plot('bull', 'Bull power', s.pick(out, 'bullPower'), '#26a69a');
  s.plot('bear', 'Bear power', s.pick(out, 'bearPower'), '#ef5350');
  s.level(0);
});
