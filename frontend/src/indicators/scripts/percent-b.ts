import { PercentB } from 'trading-signals';
import { script } from '../script';

export default script({ type: 'pb', name: 'Bollinger Bands %B', short: '%B' }, (s) => {
  const length = s.input.int('length', 'Length', 20, { min: 1, max: 2000 });
  const multiplier = s.input.float('multiplier', 'Standard deviations', 2, { min: 0.1, max: 50, step: 0.1 });
  const source = s.input.source('source', 'Source', 'close');
  s.pane();
  s.plot('pb', '%B', s.run(new PercentB({ interval: length, deviationMultiplier: multiplier }), source), '#26a69a');
  s.level(1);
  s.level(0);
});
