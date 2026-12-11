import { DMA } from 'trading-signals';
import { script } from '../script';

export default script({ type: 'dma', name: 'Dual Moving Average (DMA)', short: 'DMA' }, (s) => {
  const short = s.input.int('short', 'Short length', 10, { min: 1, max: 2000 });
  const long = s.input.int('long', 'Long length', 50, { min: 1, max: 2000 });
  const source = s.input.source('source', 'Source', 'close');
  const out = s.run(new DMA(short, long), source);
  s.plot('short', 'Short', s.pick(out, 'short'), '#26a69a', 2);
  s.plot('long', 'Long', s.pick(out, 'long'), '#ef5350', 2);
});
