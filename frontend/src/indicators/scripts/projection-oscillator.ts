import { ProjectionOscillator } from 'trading-signals';
import { script } from '../script';

export default script({ type: 'po', name: 'Projection Oscillator', short: 'PO' }, (s) => {
  const length = s.input.int('length', 'Length', 14, { min: 2, max: 2000 });
  s.pane();
  s.plot('po', 'PO', s.run(new ProjectionOscillator({ interval: length })), '#2962ff');
  s.level(80);
  s.level(20);
});
