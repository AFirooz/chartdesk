import { script } from '../script';

// The bars' own volume, coloured by the bar's direction. No library indicator: nothing to compute.
export default script({ type: 'volume', name: 'Volume', short: 'Vol' }, (s) => {
  s.pane({ format: 'compact' });
  const up = s.bars.map((bar) => (bar.close >= bar.open ? bar.volume : null));
  const down = s.bars.map((bar) => (bar.close < bar.open ? bar.volume : null));
  s.histogram('up', 'Up', up, '#26a69a');
  s.histogram('down', 'Down', down, '#ef5350');
});
