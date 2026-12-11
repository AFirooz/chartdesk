import { DerivativeOscillator } from 'trading-signals';
import { script } from '../script';

export default script({ type: 'dosc', name: 'Derivative Oscillator', short: 'DOsc' }, (s) => {
  const rsiLength = s.input.int('rsiLength', 'RSI length', 14, { min: 1, max: 2000 });
  const ema1 = s.input.int('ema1', 'First smoothing', 5, { min: 1, max: 2000 });
  const ema2 = s.input.int('ema2', 'Second smoothing', 3, { min: 1, max: 2000 });
  const sma = s.input.int('sma', 'Signal length', 9, { min: 1, max: 2000 });
  const source = s.input.source('source', 'Source', 'close');
  s.pane();
  s.warmup(rsiLength * 7);
  const out = s.run(new DerivativeOscillator({ rsiInterval: rsiLength, ema1Interval: ema1, ema2Interval: ema2, smaInterval: sma }), source);
  s.histogram('up', 'Positive', s.when(out, (x) => x >= 0), '#26a69a');
  s.histogram('down', 'Negative', s.when(out, (x) => x < 0), '#ef5350');
});
