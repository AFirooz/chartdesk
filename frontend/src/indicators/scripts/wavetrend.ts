import { WaveTrend } from 'trading-signals';
import { script } from '../script';

export default script({ type: 'wt', name: 'WaveTrend', short: 'WT' }, (s) => {
  const channel = s.input.int('channel', 'Channel length', 10, { min: 1, max: 2000 });
  const average = s.input.int('average', 'Average length', 21, { min: 1, max: 2000 });
  const smooth = s.input.int('smooth', 'Signal length', 4, { min: 1, max: 2000 });
  s.pane();
  s.warmup((channel + average) * 6);
  const out = s.run(new WaveTrend({ channelInterval: channel, averageInterval: average, smoothingInterval: smooth }));
  s.plot('wt1', 'WT 1', s.pick(out, 'wt1'), '#26a69a');
  s.plot('wt2', 'WT 2', s.pick(out, 'wt2'), '#ef5350');
  s.level(60);
  s.level(0);
  s.level(-60);
});
