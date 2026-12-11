// Drawn as two lines, below the bars while rising and above while falling, with a
// gap at each flip.

import { PSAR } from 'trading-signals';
import { script } from '../script';

export default script({ type: 'psar', name: 'Parabolic SAR', short: 'SAR' }, (s) => {
  const step = s.input.float('step', 'Start / step', 0.02, { min: 0.001, max: 1, step: 0.001 });
  const max = s.input.float('max', 'Maximum', 0.2, { min: 0.01, max: 1, step: 0.01 });
  // The library needs the maximum above the step.
  const sar = s.run(new PSAR({ accelerationStep: step, accelerationMax: Math.max(max, step + 0.001) }));
  const below = sar.map((v, i) => (v !== null && v <= s.bars[i]!.low ? v : null));
  const above = sar.map((v, i) => (v !== null && v >= s.bars[i]!.high ? v : null));
  s.plot('up', 'Rising', below, '#26a69a', 2);
  s.plot('down', 'Falling', above, '#ef5350', 2);
});
