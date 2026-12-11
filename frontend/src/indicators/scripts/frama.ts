// The library needs an even length; an odd one is rounded up.

import { FRAMA } from 'trading-signals';
import { script } from '../script';

export default script({ type: 'frama', name: 'Fractal Adaptive Moving Average (FRAMA)', short: 'FRAMA' }, (s) => {
  const length = s.input.int('length', 'Length', 16, { min: 2, max: 2000 });
  const source = s.input.source('source', 'Source', 'close');
  s.warmup(length * 4);
  s.plot('frama', 'FRAMA', s.run(new FRAMA(length + (length % 2)), source), '#f06292', 2);
});
