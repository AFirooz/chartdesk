import { RSI } from 'trading-signals';
import { script } from '../script';

export default script({ type: 'rsi', name: 'Relative Strength Index (RSI)', short: 'RSI' }, (s) => {
  const length = s.input.int('length', 'Length', 14, { min: 1, max: 2000 });
  const source = s.input.source('source', 'Source', 'close');
  s.pane();
  s.warmup(length * 7);
  s.plot('rsi', 'RSI', s.run(new RSI(length), source), '#7e57c2');
  s.level(70);
  s.level(50);
  s.level(30);
});
