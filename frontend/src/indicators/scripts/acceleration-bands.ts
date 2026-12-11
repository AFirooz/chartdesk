import { AccelerationBands } from 'trading-signals';
import { script } from '../script';

export default script({ type: 'abands', name: 'Acceleration Bands', short: 'ABANDS' }, (s) => {
  const length = s.input.int('length', 'Length', 20, { min: 1, max: 2000 });
  const width = s.input.float('width', 'Width', 4, { min: 0.1, max: 50, step: 0.1 });
  const bands = s.run(new AccelerationBands(length, width));
  s.plot('upper', 'Upper', s.pick(bands, 'upper'), '#009688');
  s.plot('middle', 'Middle', s.pick(bands, 'middle'), '#9e9e9e');
  s.plot('lower', 'Lower', s.pick(bands, 'lower'), '#009688');
});
