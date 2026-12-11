import { EMA, MACD } from 'trading-signals';
import { script } from '../script';

export default script({ type: 'macd', name: 'Moving Average Convergence Divergence (MACD)', short: 'MACD' }, (s) => {
  const fast = s.input.int('fast', 'Fast length', 12, { min: 1, max: 2000 });
  const slow = s.input.int('slow', 'Slow length', 26, { min: 1, max: 2000 });
  const signal = s.input.int('signal', 'Signal length', 9, { min: 1, max: 2000 });
  const source = s.input.source('source', 'Source', 'close');
  s.pane({ format: 'price' });
  s.warmup(Math.max(fast, slow, signal) * 6);
  const out = s.run(new MACD(new EMA(fast), new EMA(slow), new EMA(signal)), source);
  const histogram = s.pick(out, 'histogram');
  s.histogram('up', 'Positive', s.when(histogram, (x) => x >= 0), '#26a69a');
  s.histogram('down', 'Negative', s.when(histogram, (x) => x < 0), '#ef5350');
  s.plot('macd', 'MACD', s.pick(out, 'macd'), '#2962ff');
  s.plot('signal', 'Signal', s.pick(out, 'signal'), '#ff6d00');
});
