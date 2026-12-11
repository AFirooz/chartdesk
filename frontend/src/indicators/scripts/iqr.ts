import { IQR } from 'trading-signals';
import { script } from '../script';

export default script({ type: 'iqr', name: 'Interquartile Range (IQR)', short: 'IQR' }, (s) => {
  const length = s.input.int('length', 'Length', 14, { min: 2, max: 2000 });
  const source = s.input.source('source', 'Source', 'close');
  s.pane({ format: 'price' });
  s.plot('iqr', 'IQR', s.run(new IQR(length), source), '#2962ff');
});
