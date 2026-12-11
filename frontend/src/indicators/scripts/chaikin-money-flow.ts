import { CMF } from 'trading-signals';
import { script } from '../script';

export default script({ type: 'cmf', name: 'Chaikin Money Flow (CMF)', short: 'CMF' }, (s) => {
  const length = s.input.int('length', 'Length', 20, { min: 1, max: 2000 });
  s.pane();
  s.plot('cmf', 'CMF', s.run(new CMF(length)), '#26a69a');
  s.level(0);
});
