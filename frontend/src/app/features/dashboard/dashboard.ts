import { Component, computed, effect, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { KHMER_MONTHS, TransactionStore } from '../../core/services/transaction-store';
import { MoneyPipe } from '../../shared/money.pipe';

@Component({
  selector: 'app-dashboard',
  imports: [RouterLink, MoneyPipe],
  template: `
    <header class="fade-up flex items-center justify-between">
      <div>
        <h1 class="text-xl font-semibold">ផ្ទាំងគ្រប់គ្រង</h1>
        <p class="text-sm text-gray-500">{{ monthLabel }}</p>
      </div>
      <a
        routerLink="/add"
        class="press hidden items-center gap-2 rounded-xl bg-primary px-4 py-2 text-sm text-white lg:inline-flex"
      >
        <i class="ti ti-plus" aria-hidden="true"></i>
        បន្ថែម
      </a>
    </header>

    <section class="mt-5 grid grid-cols-2 gap-3 md:grid-cols-3">
      <div class="fade-up col-span-2 rounded-2xl bg-primary p-4 text-white md:col-span-1">
        <p class="text-sm text-white/75">សមតុល្យ · Balance</p>
        <p class="mt-1 text-2xl font-semibold">{{ displayBalance() | money }}</p>
      </div>
      <div class="fade-up rounded-2xl border border-gray-100 bg-white p-4" style="animation-delay: 60ms">
        <p class="flex items-center gap-1.5 text-sm text-gray-500">
          <i class="ti ti-trending-up text-income" aria-hidden="true"></i>
          ចំណូល
        </p>
        <p class="mt-1 text-xl font-semibold">{{ store.totalIncome() | money }}</p>
      </div>
      <div class="fade-up rounded-2xl border border-gray-100 bg-white p-4" style="animation-delay: 120ms">
        <p class="flex items-center gap-1.5 text-sm text-gray-500">
          <i class="ti ti-trending-down text-expense" aria-hidden="true"></i>
          ចំណាយ
        </p>
        <p class="mt-1 text-xl font-semibold">{{ store.totalExpense() | money }}</p>
      </div>
    </section>

    <section
      class="fade-up mt-5 rounded-2xl border border-gray-100 bg-white p-5"
      style="animation-delay: 180ms"
    >
      <h2 class="text-sm font-medium">ចំណូល vs ចំណាយ (6 ខែ)</h2>
      <div class="mt-4 flex h-36 items-end gap-2 sm:gap-3">
        @for (m of store.monthly(); track m.label) {
          <div class="flex min-w-0 flex-1 flex-col items-center gap-1">
            <div class="flex h-28 w-full items-end justify-center gap-1">
              <div
                class="w-2.5 rounded-t bg-income sm:w-3"
                [style.height.%]="barHeight(m.income)"
              ></div>
              <div
                class="w-2.5 rounded-t bg-expense sm:w-3"
                [style.height.%]="barHeight(m.expense)"
              ></div>
            </div>
            <span class="truncate text-[10px] text-gray-400">{{ m.label }}</span>
          </div>
        }
      </div>
      <div class="mt-3 flex gap-4 text-xs text-gray-500">
        <span class="flex items-center gap-1.5">
          <span class="inline-block h-2.5 w-2.5 rounded-sm bg-income"></span>
          ចំណូល
        </span>
        <span class="flex items-center gap-1.5">
          <span class="inline-block h-2.5 w-2.5 rounded-sm bg-expense"></span>
          ចំណាយ
        </span>
      </div>
    </section>

    <section class="mt-5">
      <div class="flex items-center justify-between">
        <h2 class="text-sm font-medium">ប្រតិបត្តិការថ្មីៗ</h2>
        <a routerLink="/transactions" class="text-sm text-primary">មើលទាំងអស់</a>
      </div>
      <div class="mt-2 rounded-2xl border border-gray-100 bg-white px-4">
        @for (t of store.recent(); track t.id; let i = $index, last = $last) {
          <div
            class="fade-up flex items-center gap-3 py-3"
            [class.border-b]="!last"
            [class.border-gray-100]="!last"
            [style.animation-delay.ms]="240 + i * 70"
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
          </div>
        } @empty {
          <div class="py-10 text-center">
            <i class="ti ti-receipt text-3xl text-gray-300" aria-hidden="true"></i>
            <p class="mt-2 text-sm text-gray-500">បន្ថែមប្រតិបត្តិការដំបូងរបស់អ្នក</p>
          </div>
        }
      </div>
    </section>
  `,
})
export class Dashboard {
  readonly store = inject(TransactionStore);
  readonly displayBalance = signal(0);

  readonly monthLabel = `ខែ${KHMER_MONTHS[new Date().getMonth()]} ${new Date().getFullYear()}`;

  private readonly maxMonthly = computed(() =>
    Math.max(1, ...this.store.monthly().flatMap((m) => [m.income, m.expense])),
  );

  constructor() {
    // re-runs when data arrives from the API, so the count-up follows real data
    effect(() => this.countUp(this.store.balance(), 800));
  }

  barHeight(value: number): number {
    return Math.round((value / this.maxMonthly()) * 100);
  }

  formatDate(iso: string): string {
    const d = new Date(iso);
    return `${d.getDate()} ${KHMER_MONTHS[d.getMonth()]}`;
  }

  private countUp(target: number, duration: number): void {
    const start = performance.now();
    const tick = (now: number) => {
      const progress = Math.min((now - start) / duration, 1);
      const eased = 1 - Math.pow(1 - progress, 3);
      this.displayBalance.set(target * eased);
      if (progress < 1) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }
}
