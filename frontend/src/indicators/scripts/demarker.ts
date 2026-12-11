import { DeMarker } from 'trading-signals';
import { script } from '../script';

export default script({ type: 'dem', name: 'DeMarker', short: 'DeM' }, (s) => {
  const length = s.input.int('length', 'Length', 14, { min: 1, max: 2000 });
  s.pane();
  s.plot('dem', 'DeMarker', s.run(new DeMarker({ interval: length })), '#2962ff');
  s.level(0.7);
  s.level(0.3);
});
