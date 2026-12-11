import { CMO } from 'trading-signals';
import { script } from '../script';

export default script({ type: 'cmo', name: 'Chande Momentum Oscillator (CMO)', short: 'CMO' }, (s) => {
  const length = s.input.int('length', 'Length', 9, { min: 1, max: 2000 });
  const source = s.input.source('source', 'Source', 'close');
  s.pane();
  s.plot('cmo', 'CMO', s.run(new CMO(length), source), '#2962ff');
  s.level(50);
  s.level(0);
  s.level(-50);
});
