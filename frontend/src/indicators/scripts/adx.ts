import { ADX } from 'trading-signals';
import { script } from '../script';

export default script({ type: 'adx', name: 'Average Directional Index (ADX)', short: 'ADX' }, (s) => {
  const length = s.input.int('length', 'Length', 14, { min: 1, max: 2000 });
  s.pane();
  s.warmup(length * 8);
  s.plot('adx', 'ADX', s.run(new ADX(length)), '#ef5350');
});
