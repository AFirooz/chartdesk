import { RCI } from 'trading-signals';
import { script } from '../script';

export default script({ type: 'rci', name: 'Rank Correlation Index (RCI)', short: 'RCI' }, (s) => {
  const length = s.input.int('length', 'Length', 9, { min: 2, max: 2000 });
  const source = s.input.source('source', 'Source', 'close');
  s.pane();
  s.plot('rci', 'RCI', s.run(new RCI(length), source), '#2962ff');
  s.level(80);
  s.level(0);
  s.level(-80);
});
