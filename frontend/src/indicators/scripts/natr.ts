import { NATR } from 'trading-signals';
import { script } from '../script';

export default script({ type: 'natr', name: 'Normalized Average True Range (NATR)', short: 'NATR' }, (s) => {
  const length = s.input.int('length', 'Length', 14, { min: 1, max: 2000 });
  s.pane();
  s.warmup(length * 7);
  s.plot('natr', 'NATR', s.run(new NATR(length)), '#ef5350');
});
