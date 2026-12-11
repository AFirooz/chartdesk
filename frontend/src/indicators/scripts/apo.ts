import { APO } from 'trading-signals';
import { script } from '../script';

export default script({ type: 'apo', name: 'Absolute Price Oscillator (APO)', short: 'APO' }, (s) => {
  const fast = s.input.int('fast', 'Fast length', 12, { min: 1, max: 2000 });
  const slow = s.input.int('slow', 'Slow length', 26, { min: 1, max: 2000 });
  const source = s.input.source('source', 'Source', 'close');
  s.pane({ format: 'price' });
  s.warmup(slow * 6);
  s.plot('apo', 'APO', s.run(new APO({ fastPeriod: fast, slowPeriod: slow }), source), '#2962ff');
  s.level(0);
});
