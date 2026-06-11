import { Injectable, computed, effect, signal } from '@angular/core';
import {
  Category,
  DEFAULT_CATEGORIES,
  KHR_PER_USD,
  Transaction,
} from '../models/transaction.model';

const STORAGE_KEY = 'luykhnom.transactions.v1';

export const KHMER_MONTHS = [
  'មករា',
  'កុម្ភៈ',
  'មីនា',
  'មេសា',
  'ឧសភា',
  'មិថុនា',
  'កក្កដា',
  'សីហា',
  'កញ្ញា',
  'តុលា',
  'វិច្ឆិកា',
  'ធ្នូ',
];

export interface MonthSummary {
  label: string;
  income: number;
  expense: number;
}

@Injectable({ providedIn: 'root' })
export class TransactionStore {
  readonly categories = signal<Category[]>(DEFAULT_CATEGORIES);
  readonly transactions = signal<Transaction[]>(load());

  readonly sorted = computed(() =>
    [...this.transactions()].sort((a, b) => b.date.localeCompare(a.date)),
  );

  readonly totalIncome = computed(() => this.sumUsd('income'));
  readonly totalExpense = computed(() => this.sumUsd('expense'));
  readonly balance = computed(() => this.totalIncome() - this.totalExpense());
  readonly recent = computed(() => this.sorted().slice(0, 5));

  /** Last 6 months income vs expense in USD, oldest first. */
  readonly monthly = computed<MonthSummary[]>(() => {
    const now = new Date();
    const months: MonthSummary[] = [];
    for (let i = 5; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const prefix = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      const inMonth = this.transactions().filter((t) => t.date.startsWith(prefix));
      months.push({
        label: KHMER_MONTHS[d.getMonth()],
        income: inMonth.filter((t) => t.type === 'income').reduce((s, t) => s + toUsd(t), 0),
        expense: inMonth.filter((t) => t.type === 'expense').reduce((s, t) => s + toUsd(t), 0),
      });
    }
    return months;
  });

  constructor() {
    effect(() => {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.transactions()));
    });
  }

  add(input: Omit<Transaction, 'id'>): void {
    this.transactions.update((list) => [{ ...input, id: crypto.randomUUID() }, ...list]);
  }

  remove(id: string): void {
    this.transactions.update((list) => list.filter((t) => t.id !== id));
  }

  categoryById(id: string): Category | undefined {
    return this.categories().find((c) => c.id === id);
  }

  private sumUsd(type: Transaction['type']): number {
    return this.transactions()
      .filter((t) => t.type === type)
      .reduce((sum, t) => sum + toUsd(t), 0);
  }
}

export function toUsd(t: Transaction): number {
  return t.currency === 'USD' ? t.amount : t.amount / KHR_PER_USD;
}

function load(): Transaction[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return JSON.parse(raw) as Transaction[];
  } catch {
    /* corrupted storage falls through to seed data */
  }
  return seed();
}

/** Sample data so a first visit shows a living app instead of empty screens. */
function seed(): Transaction[] {
  const iso = (monthsAgo: number, day: number) => {
    const d = new Date();
    d.setMonth(d.getMonth() - monthsAgo);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  };
  return [
    { id: crypto.randomUUID(), type: 'income', amount: 650, currency: 'USD', categoryId: 'salary', date: iso(0, 10), note: 'ប្រាក់ខែ' },
    { id: crypto.randomUUID(), type: 'expense', amount: 12.5, currency: 'USD', categoryId: 'food', date: iso(0, 11) },
    { id: crypto.randomUUID(), type: 'expense', amount: 32800, currency: 'KHR', categoryId: 'fuel', date: iso(0, 9) },
    { id: crypto.randomUUID(), type: 'expense', amount: 200, currency: 'USD', categoryId: 'rent', date: iso(0, 5) },
    { id: crypto.randomUUID(), type: 'income', amount: 650, currency: 'USD', categoryId: 'salary', date: iso(1, 10), note: 'ប្រាក់ខែ' },
    { id: crypto.randomUUID(), type: 'expense', amount: 185, currency: 'USD', categoryId: 'food', date: iso(1, 20) },
    { id: crypto.randomUUID(), type: 'expense', amount: 200, currency: 'USD', categoryId: 'rent', date: iso(1, 5) },
    { id: crypto.randomUUID(), type: 'income', amount: 700, currency: 'USD', categoryId: 'salary', date: iso(2, 10) },
    { id: crypto.randomUUID(), type: 'expense', amount: 240, currency: 'USD', categoryId: 'food', date: iso(2, 18) },
    { id: crypto.randomUUID(), type: 'expense', amount: 82000, currency: 'KHR', categoryId: 'utilities', date: iso(2, 7) },
  ];
}
