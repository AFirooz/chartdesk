import { ADOSC } from 'trading-signals';
import { script } from '../script';

export default script({ type: 'adosc', name: 'Chaikin Oscillator', short: 'Chaikin Osc' }, (s) => {
  const fast = s.input.int('fast', 'Fast length', 3, { min: 1, max: 2000 });
  const slow = s.input.int('slow', 'Slow length', 10, { min: 1, max: 2000 });
  s.pane({ format: 'compact' });
  s.warmup(slow * 6);
  s.plot('adosc', 'Chaikin Osc', s.run(new ADOSC({ fastPeriod: fast, slowPeriod: slow })), '#ef5350');
  s.level(0);
});
