import { EMA, TSI } from 'trading-signals';
import { script } from '../script';

export default script({ type: 'tsi', name: 'True Strength Index (TSI)', short: 'TSI' }, (s) => {
  const long = s.input.int('long', 'Long length', 25, { min: 1, max: 2000 });
  const short = s.input.int('short', 'Short length', 13, { min: 1, max: 2000 });
  const signal = s.input.int('signal', 'Signal length', 13, { min: 1, max: 2000 });
  const source = s.input.source('source', 'Source', 'close');
  s.pane();
  s.warmup((long + short) * 6);
  const tsi = s.run(new TSI({ longPeriod: long, shortPeriod: short }), source);
  s.plot('tsi', 'TSI', tsi, '#2962ff');
  s.plot('signal', 'Signal', s.apply(new EMA(signal), tsi), '#ef5350');
  s.level(0);
});
