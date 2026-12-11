import { CoppockCurve } from 'trading-signals';
import { script } from '../script';

export default script({ type: 'coppock', name: 'Coppock Curve', short: 'Coppock' }, (s) => {
  const wma = s.input.int('wma', 'WMA length', 10, { min: 1, max: 2000 });
  const longRoc = s.input.int('longRoc', 'Long ROC length', 14, { min: 1, max: 2000 });
  const shortRoc = s.input.int('shortRoc', 'Short ROC length', 11, { min: 1, max: 2000 });
  const source = s.input.source('source', 'Source', 'close');
  s.pane();
  const out = s.run(new CoppockCurve({ longRocInterval: longRoc, shortRocInterval: shortRoc, wmaInterval: wma }), source);
  s.plot('coppock', 'Coppock', out, '#2962ff');
  s.level(0);
});
