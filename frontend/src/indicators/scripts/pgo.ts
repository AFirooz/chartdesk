import { PGO } from 'trading-signals';
import { script } from '../script';

export default script({ type: 'pgo', name: 'Pretty Good Oscillator (PGO)', short: 'PGO' }, (s) => {
  const length = s.input.int('length', 'Length', 14, { min: 1, max: 2000 });
  s.pane();
  s.warmup(length * 6);
  s.plot('pgo', 'PGO', s.run(new PGO({ interval: length })), '#2962ff');
  s.level(3);
  s.level(0);
  s.level(-3);
});
