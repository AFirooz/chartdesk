import { TR } from 'trading-signals';
import { script } from '../script';

export default script({ type: 'tr', name: 'True Range', short: 'TR' }, (s) => {
  s.pane({ format: 'price' });
  s.plot('tr', 'TR', s.run(new TR()), '#ef5350');
});
