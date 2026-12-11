import { UltimateOscillator } from 'trading-signals';
import { script } from '../script';

export default script({ type: 'uo', name: 'Ultimate Oscillator', short: 'UO' }, (s) => {
  const fast = s.input.int('fast', 'Fast length', 7, { min: 1, max: 2000 });
  const middle = s.input.int('middle', 'Middle length', 14, { min: 1, max: 2000 });
  const slow = s.input.int('slow', 'Slow length', 28, { min: 1, max: 2000 });
  s.pane();
  const out = s.run(new UltimateOscillator({ shortPeriod: fast, mediumPeriod: middle, longPeriod: slow }));
  s.plot('uo', 'UO', out, '#ef5350');
  s.level(70);
  s.level(30);
});
