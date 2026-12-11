import { describe, expect, it } from 'vitest';
import { matchRank } from './toolbar';

describe('matchRank', () => {
  const rsi = { value: 'rsi', label: 'Relative Strength Index (RSI)' };
  const connors = { value: 'crsi', label: 'Connors RSI' };
  const volume = { value: 'volume', label: 'Volume' };
  const klinger = { value: 'kvo', label: 'Klinger Volume Oscillator (KVO)' };
  const vstop = { value: 'vstop', label: 'Volatility Stop' };

  it('puts an exact type, name or abbreviation first', () => {
    expect(matchRank(rsi, 'rsi')).toBe(0);
    expect(matchRank(connors, 'rsi')).toBe(2);
    expect(matchRank(volume, 'Volume')).toBe(0);
    expect(matchRank(klinger, 'volume')).toBe(2);
    expect(matchRank(vstop, 'vstop')).toBe(0); // the type is searched too
  });

  it('ranks a name that starts with the text next, and needs every word', () => {
    expect(matchRank(vstop, 'vola')).toBe(1);
    expect(matchRank(klinger, 'volume osc')).toBe(2);
    expect(matchRank(klinger, 'volume rsi')).toBeNull();
    expect(matchRank(rsi, '')).toBe(2);
  });

  it('matches the other names too, without showing them', () => {
    const wsma = { value: 'smma', label: "Wilder's Smoothed Moving Average (SMMA)", alsoKnownAs: ['WSMA', 'Smoothed Moving Average'] };
    const linreg = { value: 'lsma', label: 'Linear Regression (LSMA)', alsoKnownAs: ['LINREG', 'Least Squares Moving Average'] };
    expect(matchRank(wsma, 'smma')).toBe(0);
    expect(matchRank(wsma, 'wsma')).toBe(0);
    expect(matchRank(wsma, 'smoothed mov')).toBe(1);
    expect(matchRank(linreg, 'lsma')).toBe(0);
    expect(matchRank(linreg, 'Least Square')).toBe(1);
    expect(matchRank(linreg, 'least volume')).toBeNull();
  });
});
