import { AC } from 'trading-signals';
import { script } from '../script';

export default script({ type: 'ac', name: 'Accelerator Oscillator', short: 'AC' }, (s) => {
  const fast = s.input.int('fast', 'Fast length', 5, { min: 1, max: 2000 });
  const slow = s.input.int('slow', 'Slow length', 34, { min: 1, max: 2000 });
  const signal = s.input.int('signal', 'Signal length', 5, { min: 1, max: 2000 });
  s.pane({ format: 'price' });
  const ac = s.run(new AC(fast, slow, signal));
  s.histogram('up', 'Rising', s.when(ac, (x, i) => i > 0 && x >= (ac[i - 1] ?? x)), '#26a69a');
  s.histogram('down', 'Falling', s.when(ac, (x, i) => i > 0 && x < (ac[i - 1] ?? x)), '#ef5350');
});
