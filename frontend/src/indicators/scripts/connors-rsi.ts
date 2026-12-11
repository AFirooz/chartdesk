import { ConnorsRSI } from 'trading-signals';
import { script } from '../script';

export default script({ type: 'crsi', name: 'Connors RSI', short: 'CRSI' }, (s) => {
  const rsiLength = s.input.int('rsiLength', 'RSI length', 3, { min: 1, max: 2000 });
  const streak = s.input.int('streak', 'Up/down length', 2, { min: 1, max: 2000 });
  const rank = s.input.int('rank', 'ROC length', 100, { min: 1, max: 2000 });
  const source = s.input.source('source', 'Source', 'close');
  s.pane();
  const out = s.run(new ConnorsRSI({ rsiInterval: rsiLength, streakRsiInterval: streak, percentRankInterval: rank }), source);
  s.plot('crsi', 'CRSI', out, '#2962ff');
  s.level(70);
  s.level(30);
});
