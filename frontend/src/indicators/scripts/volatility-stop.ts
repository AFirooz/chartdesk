import { VolatilityStop } from 'trading-signals';
import { script } from '../script';

export default script({ type: 'vstop', name: 'Volatility Stop', short: 'VStop' }, (s) => {
  const length = s.input.int('length', 'Length', 20, { min: 1, max: 2000 });
  const multiplier = s.input.float('multiplier', 'Multiplier', 2, { min: 0.1, max: 50, step: 0.1 });
  s.warmup(length * 7);
  const out = s.run(new VolatilityStop({ interval: length, multiplier }));
  s.plot('up', 'Up trend', out.map((r) => (r?.signal === 'BULLISH' ? r.stop : null)), '#26a69a', 2);
  s.plot('down', 'Down trend', out.map((r) => (r?.signal === 'BEARISH' ? r.stop : null)), '#ef5350', 2);
});
