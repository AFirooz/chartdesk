import { RogersSatchellVolatility } from 'trading-signals';
import { script } from '../script';

export default script({ type: 'rsv', name: 'Rogers-Satchell Volatility', short: 'RSV' }, (s) => {
  const length = s.input.int('length', 'Length', 14, { min: 1, max: 2000 });
  s.pane({ format: 4 });
  s.plot('rsv', 'RSV', s.run(new RogersSatchellVolatility(length)), '#2962ff');
});
