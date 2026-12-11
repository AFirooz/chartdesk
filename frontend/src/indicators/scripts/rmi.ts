import { RMI } from 'trading-signals';
import { script } from '../script';

export default script({ type: 'rmi', name: 'Relative Momentum Index (RMI)', short: 'RMI' }, (s) => {
  const length = s.input.int('length', 'Length', 14, { min: 1, max: 2000 });
  const lookback = s.input.int('lookback', 'Momentum length', 5, { min: 1, max: 2000 });
  const source = s.input.source('source', 'Source', 'close');
  s.pane();
  s.warmup(length * 7);
  s.plot('rmi', 'RMI', s.run(new RMI({ interval: length, momentum: lookback }), source), '#7e57c2');
  s.level(70);
  s.level(30);
});
