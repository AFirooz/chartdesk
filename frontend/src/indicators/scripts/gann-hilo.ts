import { GannHiLo } from 'trading-signals';
import { script } from '../script';

export default script({ type: 'gannhilo', name: 'Gann HiLo Activator', short: 'HiLo' }, (s) => {
  const high = s.input.int('highLength', 'High length', 13, { min: 1, max: 2000 });
  const low = s.input.int('lowLength', 'Low length', 21, { min: 1, max: 2000 });
  const out = s.run(new GannHiLo({ highInterval: high, lowInterval: low }));
  s.plot('up', 'Up trend', out.map((r) => (r?.trend === 'BULLISH' ? r.line : null)), '#26a69a', 2);
  s.plot('down', 'Down trend', out.map((r) => (r?.trend === 'BEARISH' ? r.line : null)), '#ef5350', 2);
});
