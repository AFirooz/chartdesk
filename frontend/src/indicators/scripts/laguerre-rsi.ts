import { LaguerreRSI } from 'trading-signals';
import { script } from '../script';

export default script({ type: 'lrsi', name: 'Laguerre RSI', short: 'LRSI' }, (s) => {
  const gamma = s.input.float('gamma', 'Gamma', 0.5, { min: 0.01, max: 0.99, step: 0.01 });
  const source = s.input.source('source', 'Source', 'close');
  s.pane();
  s.warmup(50);
  s.plot('lrsi', 'Laguerre RSI', s.run(new LaguerreRSI({ gamma }), source), '#2962ff');
  s.level(0.8);
  s.level(0.2);
});
