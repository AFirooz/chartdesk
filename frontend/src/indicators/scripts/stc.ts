import { STC } from 'trading-signals';
import { script } from '../script';

export default script({ type: 'stc', name: 'Schaff Trend Cycle (STC)', short: 'STC' }, (s) => {
  const cycle = s.input.int('cycle', 'Cycle length', 10, { min: 2, max: 2000 });
  const fast = s.input.int('fast', 'Fast length', 23, { min: 1, max: 2000 });
  const slow = s.input.int('slow', 'Slow length', 50, { min: 1, max: 2000 });
  const source = s.input.source('source', 'Source', 'close');
  s.pane();
  s.warmup(slow * 6);
  s.plot('stc', 'STC', s.run(new STC({ cycleInterval: cycle, fastInterval: fast, slowInterval: slow }), source), '#2962ff');
  s.level(75);
  s.level(25);
});
