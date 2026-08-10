import { describe, expect, it } from 'vitest';
import { WalletDto } from './models';
import { expenseCurrencies, spendableBalanceMinor } from './wallet-spending';

const wallet: WalletDto = {
  id: 7,
  name: 'ABA',
  icon: 'bank',
  balances: [
    { amountMinor: 120_000, currency: 'KHR' },
    { amountMinor: 0, currency: 'USD' },
  ],
};

describe('wallet expense currency rules', () => {
  it('only offers currencies with money in the selected wallet', () => {
    expect(expenseCurrencies(wallet)).toEqual(['KHR']);
  });

  it('offers no currency when the selected wallet is empty', () => {
    expect(expenseCurrencies({ ...wallet, balances: [] })).toEqual([]);
  });

  it('restores the original expense while editing its available balance', () => {
    const usdAfterExpense: WalletDto = {
      ...wallet,
      balances: [{ amountMinor: 0, currency: 'USD' }],
    };
    const original = { walletId: 7, currency: 'USD' as const, amountMinor: 500, type: 'Expense' as const };

    expect(spendableBalanceMinor(usdAfterExpense, 'USD', original)).toBe(500);
    expect(expenseCurrencies(usdAfterExpense, original)).toEqual(['USD']);
  });

  it('removes an edited income from the amount that can be spent', () => {
    const usdAfterIncome: WalletDto = {
      ...wallet,
      balances: [{ amountMinor: 500, currency: 'USD' }],
    };
    const original = { walletId: 7, currency: 'USD' as const, amountMinor: 500, type: 'Income' as const };

    expect(spendableBalanceMinor(usdAfterIncome, 'USD', original)).toBe(0);
    expect(expenseCurrencies(usdAfterIncome, original)).toEqual([]);
  });
});
