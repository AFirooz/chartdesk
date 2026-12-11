import { SuperTrend } from 'trading-signals';
import { script } from '../script';

export default script({ type: 'supertrend', name: 'Supertrend', short: 'Supertrend' }, (s) => {
  const length = s.input.int('length', 'ATR length', 10, { min: 1, max: 2000 });
  const multiplier = s.input.float('multiplier', 'Factor', 3, { min: 0.1, max: 50, step: 0.1 });
  s.warmup(length * 7);
  const out = s.run(new SuperTrend({ interval: length, multiplier }));
  s.plot('up', 'Up trend', out.map((r) => (r?.trend === 'BULLISH' ? r.supertrend : null)), '#26a69a', 2);
  s.plot('down', 'Down trend', out.map((r) => (r?.trend === 'BEARISH' ? r.supertrend : null)), '#ef5350', 2);
});
