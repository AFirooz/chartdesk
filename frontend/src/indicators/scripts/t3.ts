import { T3 } from 'trading-signals';
import { script } from '../script';

export default script({ type: 't3', name: 'Tillson T3 Moving Average', short: 'T3' }, (s) => {
  const length = s.input.int('length', 'Length', 5, { min: 1, max: 2000 });
  const factor = s.input.float('volumeFactor', 'Volume factor', 0.7, { min: 0, max: 1, step: 0.05 });
  const source = s.input.source('source', 'Source', 'close');
  s.warmup(length * 12); // six chained EMAs
  s.plot('t3', 'T3', s.run(new T3(length, factor), source), '#ffa726', 2);
});
