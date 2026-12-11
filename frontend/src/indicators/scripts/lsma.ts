// Least Squares Moving Average: the end of a regression line fitted to the last
// `length` values, read `offset` bars back (TradingView's ta.linreg). The library
// fits the line; the end point is read from its slope and intercept. Same type,
// input and line keys as before F10, so saved charts load unchanged.

import { LinearRegression } from 'trading-signals';
import { script } from '../script';

export default script(
  {
    type: 'lsma',
    name: 'Least Squares Moving Average (LSMA)',
    short: 'LSMA',
    title: (inputs) =>
      `LSMA ${inputs.length} ${inputs.source}${inputs.offset ? ` offset ${inputs.offset}` : ''}`,
  },
  (s) => {
    const length = s.input.int('length', 'Length', 25, { min: 2, max: 2000 });
    const offset = s.input.int('offset', 'Offset', 0, { min: -500, max: 500 });
    const source = s.input.source('source', 'Source', 'close');
    const fits = s.run(new LinearRegression(length), source);
    const ends = fits.map((fit) => (fit ? fit.intercept + fit.slope * (length - 1 - offset) : null));
    s.plot('lsma', 'LSMA', ends, '#ab47bc', 2);
  },
);
