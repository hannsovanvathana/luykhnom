import { Currency, Money } from './models';

/** Format integer minor units as a human string with tabular grouping. */
export function formatMoney(m: Money | null | undefined): string {
  if (!m) return '';
  return formatMinor(m.amountMinor, m.currency);
}

export function formatMinor(amountMinor: number, currency: Currency): string {
  const negative = amountMinor < 0;
  const absoluteMinor = Math.abs(amountMinor);
  const sign = negative ? '−' : '';
  if (currency === 'USD') {
    const dollars = absoluteMinor / 100;
    return sign + '$' + dollars.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }
  // KHR — whole riel, grouped, with the ៛ symbol.
  return sign + absoluteMinor.toLocaleString('en-US') + '៛';
}

/** Convert a user-typed major amount into integer minor units. */
export function toMinor(amount: number, currency: Currency): number {
  if (!Number.isFinite(amount)) return 0;
  const scale = currency === 'USD' ? 100 : 1;
  // Offset by the value's floating-point precision before rounding (for example,
  // 1.005 must become 101 cents, not 100).
  return Math.round((amount + Math.sign(amount) * Number.EPSILON * Math.abs(amount)) * scale);
}
