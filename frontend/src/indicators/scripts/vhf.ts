import { VHF } from 'trading-signals';
import { script } from '../script';

export default script({ type: 'vhf', name: 'Vertical Horizontal Filter (VHF)', short: 'VHF' }, (s) => {
  const length = s.input.int('length', 'Length', 28, { min: 2, max: 2000 });
  const source = s.input.source('source', 'Source', 'close');
  s.pane();
  s.plot('vhf', 'VHF', s.run(new VHF(length), source), '#2962ff');
});
