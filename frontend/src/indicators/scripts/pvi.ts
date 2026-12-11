import { PVI } from 'trading-signals';
import { script } from '../script';

export default script({ type: 'pvi', name: 'Positive Volume Index (PVI)', short: 'PVI' }, (s) => {
  s.pane();
  // Starts at 1,000 on the first loaded bar.
  s.plot('pvi', 'PVI', s.run(new PVI()), '#2962ff');
});
