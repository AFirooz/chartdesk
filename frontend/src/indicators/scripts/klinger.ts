import { EMA, KVO } from 'trading-signals';
import { script } from '../script';

export default script({ type: 'kvo', name: 'Klinger Volume Oscillator (KVO)', short: 'KVO' }, (s) => {
  const fast = s.input.int('fast', 'Fast length', 34, { min: 1, max: 2000 });
  const slow = s.input.int('slow', 'Slow length', 55, { min: 1, max: 2000 });
  const signal = s.input.int('signal', 'Signal length', 13, { min: 1, max: 2000 });
  s.pane({ format: 'compact' });
  s.warmup(slow * 6);
  const kvo = s.run(new KVO(fast, slow));
  s.plot('kvo', 'KVO', kvo, '#2962ff');
  s.plot('signal', 'Signal', s.apply(new EMA(signal), kvo), '#26a69a');
  s.level(0);
});
