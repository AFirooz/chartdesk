import { ROC } from 'trading-signals';
import { script } from '../script';

export default script({ type: 'roc', name: 'Rate of Change (ROC)', short: 'ROC' }, (s) => {
  const length = s.input.int('length', 'Length', 9, { min: 1, max: 2000 });
  const source = s.input.source('source', 'Source', 'close');
  s.pane();
  // The library gives a fraction; TradingView reads it in percent.
  const roc = s.run(new ROC(length), source).map((value) => (value === null ? null : value * 100));
  s.plot('roc', 'ROC', roc, '#2962ff');
  s.level(0);
});
