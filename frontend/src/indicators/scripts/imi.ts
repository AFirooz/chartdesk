import { IMI } from 'trading-signals';
import { script } from '../script';

export default script({ type: 'imi', name: 'Intraday Momentum Index (IMI)', short: 'IMI' }, (s) => {
  const length = s.input.int('length', 'Length', 14, { min: 1, max: 2000 });
  s.pane();
  s.plot('imi', 'IMI', s.run(new IMI(length)), '#2962ff');
  s.level(70);
  s.level(30);
});
