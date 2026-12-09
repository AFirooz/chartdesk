import { describe, expect, it } from 'vitest';
import { formatPrice } from './price';

describe('formatPrice', () => {
  it('uses fixed decimals and thousands separators', () => {
    expect(formatPrice(104250, 2)).toBe('104,250.00');
    expect(formatPrice(999.5, 2)).toBe('999.50');
    expect(formatPrice(1.08456, 5)).toBe('1.08456');
    expect(formatPrice(1234567.891, 0)).toBe('1,234,568');
    expect(formatPrice(-10000, 2)).toBe('-10,000.00');
  });
});
