import { MOM } from 'trading-signals';
import { script } from '../script';

export default script({ type: 'mom', name: 'Momentum', short: 'Mom' }, (s) => {
  const length = s.input.int('length', 'Length', 10, { min: 1, max: 2000 });
  const source = s.input.source('source', 'Source', 'close');
  s.pane({ format: 'price' });
  s.plot('mom', 'Momentum', s.run(new MOM(length), source), '#2962ff');
  s.level(0);
});
