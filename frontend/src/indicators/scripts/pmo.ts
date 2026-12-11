import { PMO } from 'trading-signals';
import { script } from '../script';

export default script({ type: 'pmo', name: 'Price Momentum Oscillator (PMO)', short: 'PMO' }, (s) => {
  const first = s.input.int('first', 'First smoothing', 35, { min: 1, max: 2000 });
  const second = s.input.int('second', 'Second smoothing', 20, { min: 1, max: 2000 });
  const signal = s.input.int('signal', 'Signal length', 10, { min: 1, max: 2000 });
  const source = s.input.source('source', 'Source', 'close');
  s.pane({ format: 3 });
  s.warmup((first + second) * 4);
  const out = s.run(new PMO({ smoothing1: first, smoothing2: second, signalInterval: signal }), source);
  s.plot('pmo', 'PMO', s.pick(out, 'pmo'), '#2962ff');
  s.plot('signal', 'Signal', s.pick(out, 'signal'), '#ff6d00');
  s.level(0);
});
