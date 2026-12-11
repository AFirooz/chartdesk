import { ChandeKrollStop } from 'trading-signals';
import { script } from '../script';

export default script({ type: 'chandekroll', name: 'Chande Kroll Stop', short: 'CKS' }, (s) => {
  const length = s.input.int('length', 'ATR length', 10, { min: 1, max: 2000 });
  const multiplier = s.input.float('multiplier', 'Multiplier', 1, { min: 0.1, max: 50, step: 0.1 });
  const stopLength = s.input.int('stopLength', 'Stop length', 9, { min: 1, max: 2000 });
  s.warmup(length * 7);
  const out = s.run(new ChandeKrollStop({ interval: length, multiplier, stopInterval: stopLength }));
  s.plot('long', 'Long stop', s.pick(out, 'longStop'), '#26a69a');
  s.plot('short', 'Short stop', s.pick(out, 'shortStop'), '#ef5350');
});
