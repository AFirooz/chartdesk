import { OBV } from 'trading-signals';
import { script } from '../script';

export default script({ type: 'obv', name: 'On Balance Volume (OBV)', short: 'OBV' }, (s) => {
  s.pane({ format: 'compact' });
  // Counted from the first loaded bar: the line's shape holds as history loads, its level shifts.
  s.plot('obv', 'OBV', s.run(new OBV(2)), '#2962ff');
});
