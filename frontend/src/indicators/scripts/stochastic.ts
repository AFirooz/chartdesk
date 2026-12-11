import { StochasticOscillator } from 'trading-signals';
import { script } from '../script';

export default script({ type: 'stoch', name: 'Stochastic', short: 'Stoch' }, (s) => {
  const k = s.input.int('k', '%K length', 14, { min: 1, max: 2000 });
  const smoothK = s.input.int('smoothK', '%K smoothing', 1, { min: 1, max: 2000 });
  const d = s.input.int('d', '%D smoothing', 3, { min: 1, max: 2000 });
  s.pane();
  const out = s.run(new StochasticOscillator({ kPeriod: k, kSlowingPeriod: smoothK, dPeriod: d }));
  s.plot('k', '%K', s.pick(out, 'stochK'), '#2962ff');
  s.plot('d', '%D', s.pick(out, 'stochD'), '#ff6d00');
  s.level(80);
  s.level(50);
  s.level(20);
});
