import { RelativeVolatilityIndex } from 'trading-signals';
import { script } from '../script';

export default script({ type: 'rvi', name: 'Relative Volatility Index (RVI)', short: 'RVI' }, (s) => {
  const length = s.input.int('length', 'Length', 14, { min: 1, max: 2000 });
  const stddev = s.input.int('stddev', 'Standard deviation length', 10, { min: 2, max: 2000 });
  const source = s.input.source('source', 'Source', 'close');
  s.pane();
  s.warmup(length * 6);
  s.plot('rvi', 'RVI', s.run(new RelativeVolatilityIndex({ interval: length, stddevInterval: stddev }), source), '#7e57c2');
  s.level(80);
  s.level(50);
  s.level(20);
});
