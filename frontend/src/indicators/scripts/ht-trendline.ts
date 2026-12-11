import { HTTrendline } from 'trading-signals';
import { script } from '../script';

export default script({ type: 'httrendline', name: 'Hilbert Transform Instantaneous Trendline', short: 'HT Trendline' }, (s) => {
  const source = s.input.source('source', 'Source', 'close');
  s.warmup(200);
  s.plot('trendline', 'Trendline', s.run(new HTTrendline(), source), '#7e57c2', 2);
});
