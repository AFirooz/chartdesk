import { SMA, StochasticRSI } from 'trading-signals';
import { script } from '../script';

export default script({ type: 'stochrsi', name: 'Stochastic RSI', short: 'Stoch RSI' }, (s) => {
  const k = s.input.int('k', 'K', 3, { min: 1, max: 2000 });
  const d = s.input.int('d', 'D', 3, { min: 1, max: 2000 });
  const rsiLength = s.input.int('rsiLength', 'RSI length', 14, { min: 1, max: 2000 });
  const source = s.input.source('source', 'Source', 'close');
  s.pane();
  s.warmup(rsiLength * 7);
  // The library gives the raw stochastic of the RSI (0 to 1); K and D smooth it, as TradingView does.
  const raw = s.run(new StochasticRSI(rsiLength), source).map((v) => (v === null ? null : v * 100));
  const kLine = s.apply(new SMA(k), raw);
  s.plot('k', 'K', kLine, '#2962ff');
  s.plot('d', 'D', s.apply(new SMA(d), kLine), '#ff6d00');
  s.level(80);
  s.level(50);
  s.level(20);
});
