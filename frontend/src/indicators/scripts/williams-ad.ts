import { WAD } from 'trading-signals';
import { script } from '../script';

export default script({ type: 'wad', name: 'Williams Accumulation/Distribution', short: 'WAD' }, (s) => {
  s.pane({ format: 'price' });
  // Counted from the first loaded bar: the line's shape holds as history loads, its level shifts.
  s.plot('wad', 'WAD', s.run(new WAD()), '#2962ff');
});
