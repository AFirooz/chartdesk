import { TTMSqueeze } from 'trading-signals';
import { script } from '../script';

export default script({ type: 'squeeze', name: 'TTM Squeeze', short: 'Squeeze' }, (s) => {
  const bbLength = s.input.int('bbLength', 'Bands length', 20, { min: 2, max: 2000 });
  const bbMultiplier = s.input.float('bbMultiplier', 'Bands multiplier', 2, { min: 0.1, max: 50, step: 0.1 });
  const kcLength = s.input.int('kcLength', 'Keltner length', 20, { min: 2, max: 2000 });
  const kcMultiplier = s.input.float('kcMultiplier', 'Keltner multiplier', 1.5, { min: 0.1, max: 50, step: 0.1 });
  s.pane({ format: 'price' });
  s.warmup(kcLength * 4);
  const out = s.run(new TTMSqueeze({ bbInterval: bbLength, bbMultiplier, kcInterval: kcLength, kcMultiplier }));
  const momentum = s.pick(out, 'momentum');
  s.histogram('up', 'Positive', s.when(momentum, (x) => x >= 0), '#26a69a');
  s.histogram('down', 'Negative', s.when(momentum, (x) => x < 0), '#ef5350');
});
