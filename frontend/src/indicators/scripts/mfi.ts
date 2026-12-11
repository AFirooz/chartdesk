import { MFI } from 'trading-signals';
import { script } from '../script';

export default script({ type: 'mfi', name: 'Money Flow Index (MFI)', short: 'MFI' }, (s) => {
  const length = s.input.int('length', 'Length', 14, { min: 1, max: 2000 });
  s.pane();
  s.plot('mfi', 'MFI', s.run(new MFI(length)), '#7e57c2');
  s.level(80);
  s.level(50);
  s.level(20);
});
