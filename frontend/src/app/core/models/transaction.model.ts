export type TransactionType = 'income' | 'expense';
export type Currency = 'USD' | 'KHR';

/** Display-time conversion rate; replaced by a live rate once the API exists. */
export const KHR_PER_USD = 4100;

export interface Transaction {
  id: string;
  type: TransactionType;
  amount: number;
  currency: Currency;
  categoryId: string;
  /** ISO date string, e.g. 2026-06-11 */
  date: string;
  note?: string;
  /** Storage key of an attached receipt photo. */
  receiptKey?: string;
}

export interface Category {
  id: string;
  nameKh: string;
  nameEn: string;
  /** Tabler icon name, e.g. "tools-kitchen-2" — never emoji */
  icon: string;
  type: TransactionType;
}

export const DEFAULT_CATEGORIES: Category[] = [
  { id: 'food', nameKh: 'អាហារ', nameEn: 'Food', icon: 'tools-kitchen-2', type: 'expense' },
  { id: 'fuel', nameKh: 'សាំង', nameEn: 'Fuel', icon: 'gas-station', type: 'expense' },
  { id: 'rent', nameKh: 'ជួលផ្ទះ', nameEn: 'Rent', icon: 'home', type: 'expense' },
  { id: 'utilities', nameKh: 'ទឹកភ្លើង', nameEn: 'Utilities', icon: 'bolt', type: 'expense' },
  { id: 'phone', nameKh: 'ទូរស័ព្ទ', nameEn: 'Phone', icon: 'device-mobile', type: 'expense' },
  { id: 'entertainment', nameKh: 'កម្សាន្ត', nameEn: 'Entertainment', icon: 'device-tv', type: 'expense' },
  { id: 'health', nameKh: 'សុខភាព', nameEn: 'Health', icon: 'heartbeat', type: 'expense' },
  { id: 'other-expense', nameKh: 'ផ្សេងៗ', nameEn: 'Other', icon: 'dots', type: 'expense' },
  { id: 'salary', nameKh: 'ប្រាក់ខែ', nameEn: 'Salary', icon: 'briefcase', type: 'income' },
  { id: 'gift', nameKh: 'អំណោយ', nameEn: 'Gift', icon: 'gift', type: 'income' },
  { id: 'other-income', nameKh: 'ចំណូលផ្សេងៗ', nameEn: 'Other income', icon: 'coin', type: 'income' },
];
