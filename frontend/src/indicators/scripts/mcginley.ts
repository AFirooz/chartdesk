import { McGinleyDynamic } from 'trading-signals';
import { script } from '../script';

export default script({ type: 'mcginley', name: 'McGinley Dynamic', short: 'McGinley' }, (s) => {
  const length = s.input.int('length', 'Length', 14, { min: 1, max: 2000 });
  const source = s.input.source('source', 'Source', 'close');
  s.warmup(length * 4);
  s.plot('mcginley', 'McGinley', s.run(new McGinleyDynamic(length), source), '#607d8b', 2);
});
