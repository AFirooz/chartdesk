import { DonchianChannels } from 'trading-signals';
import { script } from '../script';

export default script({ type: 'dc', name: 'Donchian Channels (DC)', short: 'DC' }, (s) => {
  const length = s.input.int('length', 'Length', 20, { min: 1, max: 2000 });
  const bands = s.run(new DonchianChannels(length));
  s.plot('upper', 'Upper', s.pick(bands, 'upper'), '#2962ff');
  s.plot('middle', 'Basis', s.pick(bands, 'middle'), '#ff6d00');
  s.plot('lower', 'Lower', s.pick(bands, 'lower'), '#2962ff');
});
