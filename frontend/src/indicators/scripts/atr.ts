import { ATR } from 'trading-signals';
import { script } from '../script';

export default script({ type: 'atr', name: 'Average True Range (ATR)', short: 'ATR' }, (s) => {
  const length = s.input.int('length', 'Length', 14, { min: 1, max: 2000 });
  s.pane({ format: 'price' });
  s.warmup(length * 7);
  s.plot('atr', 'ATR', s.run(new ATR(length)), '#ef5350');
});
