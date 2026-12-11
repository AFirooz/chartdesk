import { ALMA } from 'trading-signals';
import { script } from '../script';

export default script({ type: 'alma', name: 'Arnaud Legoux Moving Average (ALMA)', short: 'ALMA' }, (s) => {
  const length = s.input.int('length', 'Length', 9, { min: 1, max: 2000 });
  const offset = s.input.float('offset', 'Offset', 0.85, { min: 0, max: 1, step: 0.05 });
  const sigma = s.input.float('sigma', 'Sigma', 6, { min: 0.1, max: 100, step: 0.5 });
  const source = s.input.source('source', 'Source', 'close');
  s.plot('alma', 'ALMA', s.run(new ALMA(length, offset, sigma), source), '#26c6da', 2);
});
