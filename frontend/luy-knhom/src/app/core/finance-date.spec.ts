import { financeDateKey, financeMonthKey } from './finance-date';

describe('finance calendar keys', () => {
  it('moves UTC evening timestamps into the next Cambodia day', () => {
    const timestamp = new Date('2026-07-31T18:00:00Z');
    expect(financeDateKey(timestamp)).toBe('2026-08-01');
    expect(financeMonthKey(timestamp)).toBe('2026-08');
  });
});
