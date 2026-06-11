import { Currency } from './transaction.model';

export interface Debt {
  _id: string;
  borrowerName: string;
  amount: number;
  currency: Currency;
  /** ISO date string, e.g. 2026-07-01 */
  dueDate: string;
  note?: string;
  status: 'pending' | 'paid';
  telegramChatId?: string;
  telegramDeepLink?: string | null;
  linkCode: string;
  lastQrMd5?: string;
  paidAt?: string;
  reminders: { sentAt: string; kind: string }[];
}

export interface DebtInput {
  borrowerName: string;
  amount: number;
  currency: Currency;
  dueDate: string;
  note?: string;
  telegramChatId?: string;
}
