import { SuperSmoother } from 'trading-signals';
import { script } from '../script';

export default script({ type: 'supersmoother', name: 'Ehlers Super Smoother', short: 'SuperSmoother' }, (s) => {
  const length = s.input.int('length', 'Length', 20, { min: 2, max: 2000 });
  const source = s.input.source('source', 'Source', 'close');
  s.warmup(length * 4);
  s.plot('supersmoother', 'SuperSmoother', s.run(new SuperSmoother(length), source), '#009688', 2);
});
