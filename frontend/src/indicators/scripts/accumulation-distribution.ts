import { AD } from 'trading-signals';
import { script } from '../script';

export default script({ type: 'ad', name: 'Accumulation/Distribution', short: 'A/D' }, (s) => {
  s.pane({ format: 'compact' });
  // Counted from the first loaded bar: the line's shape holds as history loads, its level shifts.
  s.plot('ad', 'A/D', s.run(new AD()), '#7e57c2');
});
