import { PVT } from 'trading-signals';
import { script } from '../script';

export default script({ type: 'pvt', name: 'Price Volume Trend (PVT)', short: 'PVT' }, (s) => {
  s.pane({ format: 'compact' });
  // Counted from the first loaded bar: the line's shape holds as history loads, its level shifts.
  s.plot('pvt', 'PVT', s.run(new PVT()), '#2962ff');
});
