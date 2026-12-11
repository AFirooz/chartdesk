import { FisherTransform } from 'trading-signals';
import { script } from '../script';

export default script({ type: 'fisher', name: 'Fisher Transform', short: 'Fisher' }, (s) => {
  const length = s.input.int('length', 'Length', 9, { min: 1, max: 2000 });
  s.pane();
  const fisher = s.run(new FisherTransform(length));
  s.plot('fisher', 'Fisher', fisher, '#2962ff');
  s.plot('trigger', 'Trigger', s.shift(fisher, 1).slice(0, fisher.length), '#ff6d00');
  s.level(1.5);
  s.level(0.75);
  s.level(0);
  s.level(-0.75);
  s.level(-1.5);
});
