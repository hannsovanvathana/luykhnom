import { Currency, Money } from './models';

/** Format integer minor units as a human string with tabular grouping. */
export function formatMoney(m: Money | null | undefined): string {
  if (!m) return '';
  return formatMinor(m.amountMinor, m.currency);
}

export function formatMinor(amountMinor: number, currency: Currency): string {
  if (currency === 'USD') {
    const dollars = amountMinor / 100;
    return '$' + dollars.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }
  // KHR — whole riel, grouped, with the ៛ symbol.
  return amountMinor.toLocaleString('en-US') + '៛';
}

/** Convert a user-typed major amount into integer minor units. */
export function toMinor(amount: number, currency: Currency): number {
  return currency === 'USD' ? Math.round(amount * 100) : Math.round(amount);
}
