import { Currency, TxType, WalletDto } from './models';

export const SUPPORTED_CURRENCIES: readonly Currency[] = ['KHR', 'USD'];

/** The record being edited, used to calculate the wallet balance without that record. */
export interface OriginalWalletMovement {
  walletId: number | null;
  currency: Currency;
  amountMinor: number;
  type: TxType;
}

export function walletBalanceMinor(wallet: WalletDto, currency: Currency): number {
  return wallet.balances.find((balance) => balance.currency === currency)?.amountMinor ?? 0;
}

/**
 * Money available before applying the transaction currently being edited.
 * Wallet snapshots already include that transaction, so remove its effect first.
 */
export function spendableBalanceMinor(
  wallet: WalletDto,
  currency: Currency,
  original: OriginalWalletMovement | null = null,
): number {
  const current = walletBalanceMinor(wallet, currency);
  if (!original || original.walletId !== wallet.id || original.currency !== currency) return current;

  const originalEffect = original.type === 'Income'
    ? original.amountMinor
    : -original.amountMinor;
  return current - originalEffect;
}

/** Expense entry only offers currencies that contain spendable money in this wallet. */
export function expenseCurrencies(
  wallet: WalletDto,
  original: OriginalWalletMovement | null = null,
): Currency[] {
  return SUPPORTED_CURRENCIES.filter(
    (currency) => spendableBalanceMinor(wallet, currency, original) > 0,
  );
}
