import { ForceIndex } from 'trading-signals';
import { script } from '../script';

export default script({ type: 'fi', name: 'Elder Force Index', short: 'EFI' }, (s) => {
  const length = s.input.int('length', 'Length', 13, { min: 1, max: 2000 });
  s.pane({ format: 'compact' });
  s.warmup(length * 6);
  s.plot('fi', 'EFI', s.run(new ForceIndex(length)), '#ef5350');
  s.level(0);
});
