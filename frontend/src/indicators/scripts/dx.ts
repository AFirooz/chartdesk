import { DX } from 'trading-signals';
import { script } from '../script';

export default script({ type: 'dx', name: 'Directional Movement Index (DX)', short: 'DX' }, (s) => {
  const length = s.input.int('length', 'Length', 14, { min: 1, max: 2000 });
  s.pane();
  s.warmup(length * 7);
  s.plot('dx', 'DX', s.run(new DX(length)), '#ef5350');
});
