import { describe, expect, it } from 'vitest';
import { formatMinor, toMinor } from './money';

describe('money helpers', () => {
  it('converts USD major units to integer cents', () => {
    expect(toMinor(12.34, 'USD')).toBe(1234);
    expect(toMinor(1.005, 'USD')).toBe(101);
  });

  it('keeps KHR in whole riel', () => {
    expect(toMinor(12_345.4, 'KHR')).toBe(12_345);
  });

  it('formats currencies without combining them', () => {
    expect(formatMinor(1234, 'USD')).toBe('$12.34');
    expect(formatMinor(12_345, 'KHR')).toContain('12,345');
  });

  it('places a real minus sign before the currency symbol', () => {
    expect(formatMinor(-1234, 'USD')).toBe('−$12.34');
    expect(formatMinor(-12_345, 'KHR')).toBe('−12,345៛');
  });
});
