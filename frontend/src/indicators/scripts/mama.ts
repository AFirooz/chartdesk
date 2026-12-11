import { MAMA } from 'trading-signals';
import { script } from '../script';

export default script({ type: 'mama', name: 'MESA Adaptive Moving Average (MAMA)', short: 'MAMA' }, (s) => {
  const fast = s.input.float('fastLimit', 'Fast limit', 0.5, { min: 0.01, max: 1, step: 0.01 });
  const slow = s.input.float('slowLimit', 'Slow limit', 0.05, { min: 0.01, max: 1, step: 0.01 });
  const source = s.input.source('source', 'Source', 'close');
  s.warmup(200);
  const out = s.run(new MAMA({ fastLimit: fast, slowLimit: slow }), source);
  s.plot('mama', 'MAMA', s.pick(out, 'mama'), '#ef5350', 2);
  s.plot('fama', 'FAMA', s.pick(out, 'fama'), '#42a5f5', 2);
});
