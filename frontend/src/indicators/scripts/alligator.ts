// Bill Williams' Alligator: smoothed averages of the bar's midpoint. The library
// delays each line by its shift, so a line ends on the last bar instead of being
// drawn ahead of it as on TradingView.

import { Alligator } from 'trading-signals';
import { script } from '../script';

export default script({ type: 'alligator', name: 'Williams Alligator', short: 'Alligator' }, (s) => {
  const jaw = s.input.int('jaw', 'Jaw length', 13, { min: 1, max: 2000 });
  const jawShift = s.input.int('jawShift', 'Jaw offset', 8, { min: 0, max: 500 });
  const teeth = s.input.int('teeth', 'Teeth length', 8, { min: 1, max: 2000 });
  const teethShift = s.input.int('teethShift', 'Teeth offset', 5, { min: 0, max: 500 });
  const lips = s.input.int('lips', 'Lips length', 5, { min: 1, max: 2000 });
  const lipsShift = s.input.int('lipsShift', 'Lips offset', 3, { min: 0, max: 500 });
  s.warmup(Math.max(jaw, teeth, lips) * 7);
  const out = s.run(
    new Alligator({
      jawInterval: jaw,
      jawShift,
      teethInterval: teeth,
      teethShift,
      lipsInterval: lips,
      lipsShift,
    }),
  );
  s.plot('jaw', 'Jaw', s.pick(out, 'jaw'), '#2962ff');
  s.plot('teeth', 'Teeth', s.pick(out, 'teeth'), '#e91e63');
  s.plot('lips', 'Lips', s.pick(out, 'lips'), '#66bb6a');
});
