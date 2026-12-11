import { BollingerBands, BollingerBandsWidth } from 'trading-signals';
import { script } from '../script';

export default script({ type: 'bbw', name: 'Bollinger Bands Width (BBW)', short: 'BBW' }, (s) => {
  const length = s.input.int('length', 'Length', 20, { min: 1, max: 2000 });
  const multiplier = s.input.float('multiplier', 'Standard deviations', 2, { min: 0.1, max: 50, step: 0.1 });
  const source = s.input.source('source', 'Source', 'close');
  s.pane({ format: 4 });
  s.plot('bbw', 'BBW', s.run(new BollingerBandsWidth(new BollingerBands(length, multiplier)), source), '#2962ff');
});
