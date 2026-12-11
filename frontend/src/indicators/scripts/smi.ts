import { SMI } from 'trading-signals';
import { script } from '../script';

export default script({ type: 'smi', name: 'Stochastic Momentum Index (SMI)', short: 'SMI' }, (s) => {
  const length = s.input.int('length', 'Length', 10, { min: 1, max: 2000 });
  const first = s.input.int('first', 'First smoothing', 3, { min: 1, max: 2000 });
  const second = s.input.int('second', 'Second smoothing', 3, { min: 1, max: 2000 });
  s.pane();
  s.warmup((length + first + second) * 4);
  s.plot('smi', 'SMI', s.run(new SMI({ interval: length, smooth1: first, smooth2: second })), '#2962ff');
  s.level(40);
  s.level(0);
  s.level(-40);
});
