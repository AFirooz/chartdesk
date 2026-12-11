import { GAPO } from 'trading-signals';
import { script } from '../script';

export default script({ type: 'gapo', name: 'Gopalakrishnan Range Index (GAPO)', short: 'GAPO' }, (s) => {
  const length = s.input.int('length', 'Length', 14, { min: 2, max: 2000 });
  s.pane();
  s.plot('gapo', 'GAPO', s.run(new GAPO(length)), '#2962ff');
});
