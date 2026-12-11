import { UlcerIndex } from 'trading-signals';
import { script } from '../script';

export default script({ type: 'ui', name: 'Ulcer Index', short: 'UI' }, (s) => {
  const length = s.input.int('length', 'Length', 14, { min: 1, max: 2000 });
  const source = s.input.source('source', 'Source', 'close');
  s.pane();
  s.plot('ui', 'Ulcer', s.run(new UlcerIndex(length), source), '#2962ff');
});
