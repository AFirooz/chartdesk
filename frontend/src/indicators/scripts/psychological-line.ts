import { PSL } from 'trading-signals';
import { script } from '../script';

export default script({ type: 'psl', name: 'Psychological Line', short: 'PSL' }, (s) => {
  const length = s.input.int('length', 'Length', 12, { min: 1, max: 2000 });
  const source = s.input.source('source', 'Source', 'close');
  s.pane();
  s.plot('psl', 'PSL', s.run(new PSL({ interval: length }), source), '#2962ff');
  s.level(75);
  s.level(25);
});
