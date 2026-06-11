import { Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Transaction } from '../../core/models/transaction.model';
import { KHMER_MONTHS, TransactionStore } from '../../core/services/transaction-store';
import { fileUrl } from '../../core/services/upload.service';
import { MoneyPipe } from '../../shared/money.pipe';

@Component({
  selector: 'app-transaction-list',
  imports: [RouterLink, MoneyPipe],
  template: `
    <header class="fade-up flex items-center justify-between">
      <div>
        <h1 class="text-xl font-semibold">ប្រតិបត្តិការ</h1>
        <p class="text-sm text-gray-500">{{ store.sorted().length }} កំណត់ត្រា</p>
      </div>
      <a
        routerLink="/add"
        class="press hidden items-center gap-2 rounded-xl bg-primary px-4 py-2 text-sm text-white lg:inline-flex"
      >
        <i class="ti ti-plus" aria-hidden="true"></i>
        បន្ថែម
      </a>
    </header>

    <div class="mt-5 rounded-2xl border border-gray-100 bg-white px-4">
      @for (t of store.sorted(); track t.id; let i = $index, last = $last) {
        <div
          class="fade-up flex items-center gap-3 py-3"
          [class.border-b]="!last"
          [class.border-gray-100]="!last"
          [style.animation-delay.ms]="60 + (i < 10 ? i * 50 : 0)"
        >
          <span class="flex h-10 w-10 items-center justify-center rounded-full bg-gray-50">
            <i
              class="ti ti-{{ store.categoryById(t.categoryId)?.icon ?? 'cash' }} text-lg text-gray-500"
              aria-hidden="true"
            ></i>
          </span>
          <div class="min-w-0 flex-1">
            <p class="truncate text-sm">
              {{ store.categoryById(t.categoryId)?.nameKh ?? t.categoryId }}
              @if (t.note) {
                <span class="text-gray-400">· {{ t.note }}</span>
              }
            </p>
            <p class="text-xs text-gray-400">{{ formatDate(t.date) }}</p>
          </div>
          <span
            class="text-sm font-medium"
            [class.text-income]="t.type === 'income'"
            [class.text-expense]="t.type === 'expense'"
          >
            {{ t.type === 'income' ? '+' : '-' }}{{ t.amount | money: t.currency }}
          </span>
          @if (t.receiptKey) {
            <a
              [href]="receiptUrl(t.receiptKey)"
              target="_blank"
              rel="noopener"
              aria-label="មើលបង្កាន់ដៃ"
              class="press flex h-9 w-9 items-center justify-center rounded-full text-gray-400 hover:bg-gray-50"
            >
              <i class="ti ti-photo text-lg" aria-hidden="true"></i>
            </a>
          }
          <button
            type="button"
            (click)="remove(t)"
            aria-label="លុបប្រតិបត្តិការ"
            class="press flex h-9 w-9 items-center justify-center rounded-full text-gray-300 hover:bg-red-50 hover:text-expense"
          >
            <i class="ti ti-trash text-lg" aria-hidden="true"></i>
          </button>
        </div>
      } @empty {
        <div class="py-14 text-center">
          <i class="ti ti-receipt text-4xl text-gray-300" aria-hidden="true"></i>
          <p class="mt-3 text-sm text-gray-500">មិនទាន់មានប្រតិបត្តិការទេ</p>
          <a
            routerLink="/add"
            class="press mt-4 inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2 text-sm text-white"
          >
            <i class="ti ti-plus" aria-hidden="true"></i>
            បន្ថែមឥឡូវនេះ
          </a>
        </div>
      }
    </div>
  `,
})
export class TransactionList {
  readonly store = inject(TransactionStore);

  formatDate(iso: string): string {
    const d = new Date(iso);
    return `${d.getDate()} ${KHMER_MONTHS[d.getMonth()]} ${d.getFullYear()}`;
  }

  remove(t: Transaction): void {
    if (confirm('លុបប្រតិបត្តិការនេះមែនទេ?')) {
      void this.store.remove(t.id);
    }
  }

  receiptUrl(key: string): string {
    return fileUrl(key);
  }
}
