import { describe, expect, it } from 'vitest';
import {
  isMeaningfulTransactionDraft,
  parseTransactionDraft,
  TRANSACTION_DRAFT_MAX_AGE_MS,
  TransactionDraft,
} from './transaction-draft';

const now = new Date('2026-08-10T10:00:00Z').getTime();
const draft: TransactionDraft = {
  version: 1,
  ownerId: 4,
  type: 'Expense',
  amountStr: '12.50',
  currency: 'USD',
  categoryId: 8,
  walletId: 2,
  note: 'Lunch',
  date: '2026-08-10',
  savedAt: now,
};

describe('transaction draft storage', () => {
  it('restores a valid recent draft', () => {
    expect(parseTransactionDraft(JSON.stringify(draft), now)).toEqual(draft);
  });

  it('rejects stale and malformed drafts', () => {
    const stale = { ...draft, savedAt: now - TRANSACTION_DRAFT_MAX_AGE_MS - 1 };
    expect(parseTransactionDraft(JSON.stringify(stale), now)).toBeNull();
    expect(parseTransactionDraft('{bad json', now)).toBeNull();
    expect(parseTransactionDraft(JSON.stringify({ ...draft, currency: 'EUR' }), now)).toBeNull();
  });

  it('does not persist a form that only contains defaults', () => {
    expect(isMeaningfulTransactionDraft({
      ...draft,
      amountStr: '0',
      categoryId: null,
      note: '',
    })).toBe(false);
  });
});
