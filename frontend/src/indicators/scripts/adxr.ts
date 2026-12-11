import { ADXR } from 'trading-signals';
import { script } from '../script';

export default script({ type: 'adxr', name: 'Average Directional Movement Rating (ADXR)', short: 'ADXR' }, (s) => {
  const length = s.input.int('length', 'Length', 14, { min: 1, max: 2000 });
  s.pane();
  s.warmup(length * 9);
  s.plot('adxr', 'ADXR', s.run(new ADXR(length)), '#ef5350');
});
