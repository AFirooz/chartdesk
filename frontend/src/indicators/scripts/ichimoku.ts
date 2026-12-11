// Ichimoku Cloud, as TradingView draws it. Each line is a range midpoint, the
// middle of the library's Donchian channel over its window (the library's own
// Ichimoku only answers once the longest window is full, so the shorter lines
// would start later than before F10). Span A and B are drawn `displacement - 1`
// bars ahead, Chikou (the close) `displacement - 1` bars back. Same type, input
// and line keys as before F10.

import { DonchianChannels } from 'trading-signals';
import { script } from '../script';

export default script({ type: 'ichimoku', name: 'Ichimoku Cloud', short: 'Ichimoku' }, (s) => {
  const conversion = s.input.int('conversion', 'Conversion line (Tenkan)', 9, { min: 1, max: 1000 });
  const base = s.input.int('base', 'Base line (Kijun)', 26, { min: 1, max: 1000 });
  const spanBLength = s.input.int('spanB', 'Leading span B', 52, { min: 1, max: 1000 });
  const displacement = s.input.int('displacement', 'Displacement', 26, { min: 1, max: 500 });
  const shift = displacement - 1;
  const midpoint = (length: number) => s.pick(s.run(new DonchianChannels(length)), 'middle');
  const tenkan = midpoint(conversion);
  const kijun = midpoint(base);
  const spanA = tenkan.map((t, i) => (t === null || kijun[i] === null ? null : (t + kijun[i]!) / 2));
  const closes = s.bars.map((bar) => bar.close);
  s.plot('tenkan', 'Conversion (Tenkan)', tenkan, '#2962ff');
  s.plot('kijun', 'Base (Kijun)', kijun, '#b71c1c');
  s.plot('chikou', 'Lagging (Chikou)', s.shift(closes, -shift), '#43a047');
  s.plot('spanA', 'Leading span A', s.shift(spanA, shift), '#a5d6a7');
  s.plot('spanB', 'Leading span B', s.shift(midpoint(spanBLength), shift), '#ef9a9a');
  s.cloud('spanA', 'spanB');
});
