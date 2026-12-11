import { WaddahAttarExplosion } from 'trading-signals';
import { script } from '../script';

export default script({ type: 'wae', name: 'Waddah Attar Explosion', short: 'WAE' }, (s) => {
  const sensitivity = s.input.int('sensitivity', 'Sensitivity', 150, { min: 1, max: 100000 });
  const fast = s.input.int('fast', 'Fast length', 20, { min: 1, max: 2000 });
  const slow = s.input.int('slow', 'Slow length', 40, { min: 1, max: 2000 });
  const bands = s.input.int('bands', 'Bands length', 20, { min: 1, max: 2000 });
  const multiplier = s.input.float('multiplier', 'Bands multiplier', 2, { min: 0.1, max: 50, step: 0.1 });
  s.pane({ format: 'compact' });
  s.warmup(slow * 6);
  const out = s.run(new WaddahAttarExplosion({ sensitivity, shortInterval: fast, longInterval: slow, bandsInterval: bands, bandsMultiplier: multiplier }));
  const trend = s.pick(out, 'trend');
  s.histogram('up', 'Positive', s.when(trend, (x) => x >= 0), '#26a69a');
  s.histogram('down', 'Negative', s.when(trend, (x) => x < 0), '#ef5350');
  s.plot('explosion', 'Explosion line', s.pick(out, 'explosion'), '#f7c948');
  s.plot('deadZone', 'Dead zone', s.pick(out, 'deadZone'), '#2962ff');
});
