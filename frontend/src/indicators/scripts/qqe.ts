import { QQE } from 'trading-signals';
import { script } from '../script';

export default script({ type: 'qqe', name: 'Quantitative Qualitative Estimation (QQE)', short: 'QQE' }, (s) => {
  const rsiLength = s.input.int('rsiLength', 'RSI length', 14, { min: 1, max: 2000 });
  const smooth = s.input.int('smooth', 'Smoothing', 5, { min: 1, max: 2000 });
  const factor = s.input.float('factor', 'Fast factor', 4.236, { min: 0.1, max: 50, step: 0.001 });
  const source = s.input.source('source', 'Source', 'close');
  s.pane();
  s.warmup(rsiLength * 10);
  const out = s.run(new QQE({ rsiInterval: rsiLength, smoothInterval: smooth, fastFactor: factor }), source);
  s.plot('rsi', 'Smoothed RSI', s.pick(out, 'rsiMa'), '#2962ff', 2);
  s.plot('trail', 'Trailing line', s.pick(out, 'trailingStop'), '#ff6d00');
  s.level(50);
});
