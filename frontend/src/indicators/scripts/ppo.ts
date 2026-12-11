import { PPO } from 'trading-signals';
import { script } from '../script';

export default script({ type: 'ppo', name: 'Percentage Price Oscillator (PPO)', short: 'PPO' }, (s) => {
  const fast = s.input.int('fast', 'Fast length', 12, { min: 1, max: 2000 });
  const slow = s.input.int('slow', 'Slow length', 26, { min: 1, max: 2000 });
  const source = s.input.source('source', 'Source', 'close');
  s.pane();
  s.warmup(slow * 6);
  s.plot('ppo', 'PPO', s.run(new PPO({ fastPeriod: fast, slowPeriod: slow }), source), '#2962ff');
  s.level(0);
});
