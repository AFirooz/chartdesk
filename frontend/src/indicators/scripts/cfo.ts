import { CFO } from 'trading-signals';
import { script } from '../script';

export default script({ type: 'cfo', name: 'Chande Forecast Oscillator (CFO)', short: 'CFO' }, (s) => {
  const length = s.input.int('length', 'Length', 14, { min: 2, max: 2000 });
  const source = s.input.source('source', 'Source', 'close');
  s.pane();
  s.plot('cfo', 'CFO', s.run(new CFO(length), source), '#2962ff');
  s.level(0);
});
