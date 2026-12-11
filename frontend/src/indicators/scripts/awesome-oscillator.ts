import { AO } from 'trading-signals';
import { script } from '../script';

export default script({ type: 'ao', name: 'Awesome Oscillator', short: 'AO' }, (s) => {
  const fast = s.input.int('fast', 'Fast length', 5, { min: 1, max: 2000 });
  const slow = s.input.int('slow', 'Slow length', 34, { min: 1, max: 2000 });
  s.pane({ format: 'price' });
  const ao = s.run(new AO(fast, slow));
  s.histogram('up', 'Rising', s.when(ao, (x, i) => i > 0 && x >= (ao[i - 1] ?? x)), '#26a69a');
  s.histogram('down', 'Falling', s.when(ao, (x, i) => i > 0 && x < (ao[i - 1] ?? x)), '#ef5350');
});
