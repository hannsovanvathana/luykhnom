import { Currency, TxType } from './models';
import { safeStorage } from './safe-storage';

export const TRANSACTION_DRAFT_KEY = 'lk_transaction_draft_v1';
export const TRANSACTION_DRAFT_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

export interface TransactionDraft {
  version: 1;
  ownerId: number | null;
  type: TxType;
  amountStr: string;
  currency: Currency;
  categoryId: number | null;
  walletId: number | null;
  note: string;
  date: string;
  savedAt: number;
}

function nullableId(value: unknown): number | null | undefined {
  if (value === null) return null;
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0 ? value : undefined;
}

/** Safely validate stored JSON before any value reaches the entry form. */
export function parseTransactionDraft(raw: string | null, now = Date.now()): TransactionDraft | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as Partial<TransactionDraft>;
    const ownerId = nullableId(value.ownerId);
    const categoryId = nullableId(value.categoryId);
    const walletId = nullableId(value.walletId);
    if (value.version !== 1 || ownerId === undefined || categoryId === undefined || walletId === undefined) return null;
    if (value.type !== 'Income' && value.type !== 'Expense') return null;
    if (value.currency !== 'KHR' && value.currency !== 'USD') return null;
    if (typeof value.amountStr !== 'string' || value.amountStr.length > 60
        || !/^[0-9.+\-*/×−÷]+$/.test(value.amountStr)) return null;
    if (typeof value.note !== 'string' || typeof value.date !== 'string'
        || !/^\d{4}-\d{2}-\d{2}$/.test(value.date)) return null;
    if (typeof value.savedAt !== 'number' || !Number.isFinite(value.savedAt)
        || value.savedAt <= 0 || now - value.savedAt > TRANSACTION_DRAFT_MAX_AGE_MS) return null;

    return {
      version: 1,
      ownerId,
      type: value.type,
      amountStr: value.amountStr,
      currency: value.currency,
      categoryId,
      walletId,
      note: value.note.slice(0, 500),
      date: value.date,
      savedAt: value.savedAt,
    };
  } catch {
    return null;
  }
}

export function isMeaningfulTransactionDraft(draft: TransactionDraft): boolean {
  return draft.amountStr !== '0' || draft.categoryId !== null || draft.note.trim() !== '';
}

export function loadTransactionDraft(now = Date.now()): TransactionDraft | null {
  const draft = parseTransactionDraft(safeStorage.getItem(TRANSACTION_DRAFT_KEY), now);
  if (!draft) safeStorage.removeItem(TRANSACTION_DRAFT_KEY);
  return draft;
}

export function saveTransactionDraft(draft: TransactionDraft): void {
  if (!isMeaningfulTransactionDraft(draft)) {
    clearTransactionDraft();
    return;
  }
  safeStorage.setItem(TRANSACTION_DRAFT_KEY, JSON.stringify(draft));
}

export function clearTransactionDraft(): void {
  safeStorage.removeItem(TRANSACTION_DRAFT_KEY);
}
