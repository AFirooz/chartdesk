import { describe, expect, it } from 'vitest';
import { typedNumber } from './controls';

describe('typedNumber', () => {
  const percent = { min: 0, max: 100, whole: true };

  it('takes a number in range as typed', () => {
    expect(typedNumber('35', percent)).toBe(35);
  });

  it('is nothing for an emptied field, not zero', () => {
    expect(typedNumber('', percent)).toBeUndefined();
    expect(typedNumber('   ', percent)).toBeUndefined();
  });

  it('is nothing for text that is not a number', () => {
    expect(typedNumber('abc', percent)).toBeUndefined();
    expect(typedNumber('1e999', percent)).toBeUndefined();
  });

  it('clamps to the range', () => {
    expect(typedNumber('250', percent)).toBe(100);
    expect(typedNumber('-4', percent)).toBe(0);
  });

  it('rounds to a whole number only when asked', () => {
    expect(typedNumber('12.6', percent)).toBe(13);
    expect(typedNumber('2.5', { min: 0.1, max: 10, whole: false })).toBe(2.5);
  });

  it('still takes a typed zero', () => {
    expect(typedNumber('0', percent)).toBe(0);
  });
});
