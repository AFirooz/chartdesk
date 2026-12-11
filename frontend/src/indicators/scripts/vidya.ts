import { VIDYA } from 'trading-signals';
import { script } from '../script';

export default script({ type: 'vidya', name: 'Variable Index Dynamic Average (VIDYA)', short: 'VIDYA' }, (s) => {
  const length = s.input.int('length', 'Length', 20, { min: 2, max: 2000 });
  const source = s.input.source('source', 'Source', 'close');
  s.warmup(length * 4);
  s.plot('vidya', 'VIDYA', s.run(new VIDYA(length), source), '#cddc39', 2);
});
