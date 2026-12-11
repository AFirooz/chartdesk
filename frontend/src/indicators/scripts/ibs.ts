import { IBS } from 'trading-signals';
import { script } from '../script';

export default script({ type: 'ibs', name: 'Internal Bar Strength (IBS)', short: 'IBS' }, (s) => {
  s.pane();
  s.plot('ibs', 'IBS', s.run(new IBS()), '#2962ff');
  s.level(0.8);
  s.level(0.2);
});
