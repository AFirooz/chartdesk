import { EMV } from 'trading-signals';
import { script } from '../script';

export default script({ type: 'emv', name: 'Ease of Movement (EOM)', short: 'EOM' }, (s) => {
  const length = s.input.int('length', 'Length', 14, { min: 1, max: 2000 });
  s.pane({ format: 'compact' });
  s.plot('emv', 'EOM', s.run(new EMV(length)), '#26a69a');
  s.level(0);
});
