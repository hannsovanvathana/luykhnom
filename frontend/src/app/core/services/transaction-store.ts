import { HttpClient } from '@angular/common/http';
import { Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { API_BASE } from '../api';
import {
  Category,
  DEFAULT_CATEGORIES,
  KHR_PER_USD,
  Transaction,
} from '../models/transaction.model';
import { AuthService } from './auth.service';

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

interface ApiTransaction {
  _id: string;
  type: 'income' | 'expense';
  amount: number;
  currency: 'USD' | 'KHR';
  categoryId: string;
  date: string;
  note?: string;
  receiptKey?: string;
}

/**
 * Hybrid store: logged out → localStorage (offline-friendly demo mode);
 * logged in → the API. Local data is migrated to the account on first login.
 */
@Injectable({ providedIn: 'root' })
export class TransactionStore {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);

  readonly categories = signal<Category[]>(DEFAULT_CATEGORIES);
  readonly transactions = signal<Transaction[]>([]);
  readonly loading = signal(false);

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
      const loggedIn = this.auth.isLoggedIn();
      untracked(() => void this.reload(loggedIn));
    });
  }

  async add(input: Omit<Transaction, 'id'>): Promise<void> {
    if (this.auth.isLoggedIn()) {
      const doc = await firstValueFrom(
        this.http.post<ApiTransaction>(`${API_BASE}/transactions`, input),
      );
      this.transactions.update((list) => [fromApi(doc), ...list]);
    } else {
      this.transactions.update((list) => [{ ...input, id: crypto.randomUUID() }, ...list]);
      saveLocal(this.transactions());
    }
  }

  async remove(id: string): Promise<void> {
    if (this.auth.isLoggedIn()) {
      await firstValueFrom(this.http.delete(`${API_BASE}/transactions/${id}`));
      this.transactions.update((list) => list.filter((t) => t.id !== id));
    } else {
      this.transactions.update((list) => list.filter((t) => t.id !== id));
      saveLocal(this.transactions());
    }
  }

  categoryById(id: string): Category | undefined {
    return this.categories().find((c) => c.id === id);
  }

  private async reload(loggedIn: boolean): Promise<void> {
    if (!loggedIn) {
      this.transactions.set(loadLocal());
      return;
    }
    this.loading.set(true);
    try {
      await this.migrateLocalToAccount();
      const docs = await firstValueFrom(
        this.http.get<ApiTransaction[]>(`${API_BASE}/transactions`),
      );
      this.transactions.set(docs.map(fromApi));
    } catch {
      // API unreachable — keep whatever is currently shown
    } finally {
      this.loading.set(false);
    }
  }

  /** One-time: transactions created while logged out move into the account. */
  private async migrateLocalToAccount(): Promise<void> {
    const local = loadLocal();
    if (local.length === 0) return;
    for (const t of local) {
      const { id: _id, ...payload } = t;
      await firstValueFrom(this.http.post(`${API_BASE}/transactions`, payload));
    }
    localStorage.removeItem(STORAGE_KEY);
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

function fromApi(doc: ApiTransaction): Transaction {
  return {
    id: doc._id,
    type: doc.type,
    amount: doc.amount,
    currency: doc.currency,
    categoryId: doc.categoryId,
    date: doc.date,
    note: doc.note,
    receiptKey: doc.receiptKey,
  };
}

function loadLocal(): Transaction[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return JSON.parse(raw) as Transaction[];
  } catch {
    /* corrupted storage → start empty */
  }
  return [];
}

function saveLocal(transactions: Transaction[]): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(transactions));
}
