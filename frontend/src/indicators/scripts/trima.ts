import { TRIMA } from 'trading-signals';
import { script } from '../script';

export default script({ type: 'trima', name: 'Triangular Moving Average (TRIMA)', short: 'TRIMA' }, (s) => {
  const length = s.input.int('length', 'Length', 20, { min: 2, max: 2000 });
  const source = s.input.source('source', 'Source', 'close');
  s.plot('trima', 'TRIMA', s.run(new TRIMA(length), source), '#795548', 2);
});
