import { BOP } from 'trading-signals';
import { script } from '../script';

export default script({ type: 'bop', name: 'Balance of Power', short: 'BOP' }, (s) => {
  s.pane();
  s.plot('bop', 'BOP', s.run(new BOP()), '#ef5350');
  s.level(0);
});
