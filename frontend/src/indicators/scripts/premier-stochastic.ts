import { PremierStochastic } from 'trading-signals';
import { script } from '../script';

export default script({ type: 'pso', name: 'Premier Stochastic Oscillator', short: 'PSO' }, (s) => {
  const length = s.input.int('length', 'Stochastic length', 8, { min: 1, max: 2000 });
  const smooth = s.input.int('smooth', 'Smoothing', 3, { min: 1, max: 2000 });
  s.pane();
  s.warmup((length + smooth) * 6);
  s.plot('pso', 'PSO', s.run(new PremierStochastic({ stochInterval: length, smoothInterval: smooth })), '#2962ff');
  s.level(0.9);
  s.level(0.2);
  s.level(-0.2);
  s.level(-0.9);
});
