import { PVO } from 'trading-signals';
import { script } from '../script';

export default script({ type: 'pvo', name: 'Percentage Volume Oscillator (PVO)', short: 'PVO' }, (s) => {
  const fast = s.input.int('fast', 'Fast length', 12, { min: 1, max: 2000 });
  const slow = s.input.int('slow', 'Slow length', 26, { min: 1, max: 2000 });
  s.pane();
  s.warmup(slow * 6);
  s.plot('pvo', 'PVO', s.run(new PVO({ fastPeriod: fast, slowPeriod: slow })), '#26a69a');
  s.level(0);
});
