import { describe, expect, it } from 'vitest';
import { valueAt } from './common';

describe('valueAt', () => {
  const points = [
    { time: 60, value: 1 },
    { time: 120, value: NaN },
    { time: 180, value: 3 },
  ];

  it('gives the value at that time, none for a gap, before the start or past the end', () => {
    expect(valueAt(points, 180)).toBe(3);
    expect(valueAt(points, 60)).toBe(1);
    expect(valueAt(points, 120)).toBeUndefined();
    expect(valueAt(points, 0)).toBeUndefined();
    expect(valueAt(points, 240)).toBeUndefined();
    expect(valueAt([], 60)).toBeUndefined();
  });
});
