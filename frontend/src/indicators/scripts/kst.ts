import { KST, SMA } from 'trading-signals';
import { script } from '../script';

export default script({ type: 'kst', name: 'Know Sure Thing (KST)', short: 'KST' }, (s) => {
  const roc1 = s.input.int('roc1', 'ROC length 1', 10, { min: 1, max: 2000 });
  const roc2 = s.input.int('roc2', 'ROC length 2', 15, { min: 1, max: 2000 });
  const roc3 = s.input.int('roc3', 'ROC length 3', 20, { min: 1, max: 2000 });
  const roc4 = s.input.int('roc4', 'ROC length 4', 30, { min: 1, max: 2000 });
  const sma1 = s.input.int('sma1', 'SMA length 1', 10, { min: 1, max: 2000 });
  const sma2 = s.input.int('sma2', 'SMA length 2', 10, { min: 1, max: 2000 });
  const sma3 = s.input.int('sma3', 'SMA length 3', 10, { min: 1, max: 2000 });
  const sma4 = s.input.int('sma4', 'SMA length 4', 15, { min: 1, max: 2000 });
  const signal = s.input.int('signal', 'Signal length', 9, { min: 1, max: 2000 });
  const source = s.input.source('source', 'Source', 'close');
  s.pane();
  const kst = s.run(new KST({ roc1, roc2, roc3, roc4, sma1, sma2, sma3, sma4 }), source);
  s.plot('kst', 'KST', kst, '#26a69a');
  s.plot('signal', 'Signal', s.apply(new SMA(signal), kst), '#ef5350');
  s.level(0);
});
