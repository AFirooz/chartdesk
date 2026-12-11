import { ChandelierExit } from 'trading-signals';
import { script } from '../script';

export default script({ type: 'chandelier', name: 'Chandelier Exit', short: 'CE' }, (s) => {
  const length = s.input.int('length', 'ATR length', 22, { min: 1, max: 2000 });
  const multiplier = s.input.float('multiplier', 'Multiplier', 3, { min: 0.1, max: 50, step: 0.1 });
  s.warmup(length * 7);
  const out = s.run(new ChandelierExit({ interval: length, multiplier }));
  s.plot('long', 'Long stop', s.pick(out, 'long'), '#26a69a');
  s.plot('short', 'Short stop', s.pick(out, 'short'), '#ef5350');
});
