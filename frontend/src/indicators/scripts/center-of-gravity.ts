import { CG } from 'trading-signals';
import { script } from '../script';

export default script({ type: 'cg', name: 'Center of Gravity', short: 'COG' }, (s) => {
  const length = s.input.int('length', 'Length', 10, { min: 1, max: 2000 });
  const source = s.input.source('source', 'Source', 'close');
  s.pane({ format: 3 });
  s.plot('cg', 'COG', s.run(new CG(length, 3), source), '#2962ff');
});
