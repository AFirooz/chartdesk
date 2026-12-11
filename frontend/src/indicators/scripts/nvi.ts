import { NVI } from 'trading-signals';
import { script } from '../script';

export default script({ type: 'nvi', name: 'Negative Volume Index (NVI)', short: 'NVI' }, (s) => {
  s.pane();
  // Starts at 1,000 on the first loaded bar.
  s.plot('nvi', 'NVI', s.run(new NVI()), '#2962ff');
});
