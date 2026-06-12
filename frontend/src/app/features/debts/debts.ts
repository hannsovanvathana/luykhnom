import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Debt } from '../../core/models/debt.model';
import { apiErrorMessage } from '../../core/services/auth.service';
import { DebtKhqr, DebtService } from '../../core/services/debt.service';
import { KHMER_MONTHS } from '../../core/services/transaction-store';
import { MoneyPipe } from '../../shared/money.pipe';

type Filter = 'all' | 'pending' | 'overdue' | 'paid';

@Component({
  selector: 'app-debts',
  imports: [RouterLink, MoneyPipe],
  template: `
    <header class="fade-up flex items-center justify-between">
      <div>
        <h1 class="text-xl font-semibold">បំណុល</h1>
        <p class="text-sm text-gray-500">{{ service.debts().length }} កំណត់ត្រា</p>
      </div>
      <a
        routerLink="/debts/new"
        class="press inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2 text-sm text-white"
      >
        <i class="ti ti-plus" aria-hidden="true"></i>
        បន្ថែម
      </a>
    </header>

    <div class="fade-up mt-4 flex gap-2 overflow-x-auto pb-1" style="animation-delay: 60ms">
      @for (f of filters; track f.key) {
        <button
          type="button"
          (click)="filter.set(f.key)"
          class="press whitespace-nowrap rounded-full border px-3.5 py-1.5 text-sm"
          [class.bg-primary]="filter() === f.key"
          [class.text-white]="filter() === f.key"
          [class.border-primary]="filter() === f.key"
          [class.border-gray-200]="filter() !== f.key"
          [class.text-gray-600]="filter() !== f.key"
        >
          {{ f.label }} ({{ countFor(f.key) }})
        </button>
      }
    </div>

    @if (toast()) {
      <p class="fade-up mt-3 rounded-xl bg-primary-soft px-3 py-2 text-sm text-primary">
        {{ toast() }}
      </p>
    }
    @if (error()) {
      <p class="fade-up mt-3 rounded-xl bg-red-50 px-3 py-2 text-sm text-expense">{{ error() }}</p>
    }

    <div class="mt-4 flex flex-col gap-3">
      @for (d of filtered(); track d._id; let i = $index) {
        <div
          class="fade-up rounded-2xl border border-gray-100 bg-white p-4"
          [style.animation-delay.ms]="100 + (i < 8 ? i * 60 : 0)"
        >
          <div class="flex items-center gap-3">
            <div
              class="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-primary-soft text-sm font-medium text-primary"
            >
              {{ initials(d.borrowerName) }}
            </div>
            <div class="min-w-0 flex-1">
              <div class="flex items-center gap-2">
                <p class="truncate font-medium">{{ d.borrowerName }}</p>
                @if (d.telegramChatId) {
                  <i
                    class="ti ti-brand-telegram text-base text-primary"
                    title="ភ្ជាប់ Telegram រួចហើយ"
                    aria-hidden="true"
                  ></i>
                }
              </div>
              <p class="text-sm text-gray-500">
                ដល់កំណត់ {{ formatDate(d.dueDate) }} ·
                <span [class.text-expense]="isOverdue(d)">{{ dueText(d) }}</span>
              </p>
              @if (d.note) {
                <p class="mt-0.5 truncate text-xs text-gray-400">{{ d.note }}</p>
              }
            </div>
            <div class="text-right">
              <p class="font-semibold">{{ d.amount | money: d.currency }}</p>
              <span
                class="mt-1 inline-block rounded-full px-2 py-0.5 text-[11px]"
                [class.bg-primary-soft]="d.status === 'paid'"
                [class.text-primary]="d.status === 'paid'"
                [class.bg-red-50]="isOverdue(d)"
                [class.text-expense]="isOverdue(d)"
                [class.bg-gray-100]="d.status === 'pending' && !isOverdue(d)"
                [class.text-gray-500]="d.status === 'pending' && !isOverdue(d)"
              >
                {{ statusLabel(d) }}
              </span>
            </div>
          </div>

          @if (d.status === 'pending') {
            <div class="mt-3 flex flex-wrap items-center gap-2 border-t border-gray-100 pt-3">
              <button
                type="button"
                (click)="remind(d)"
                [disabled]="busyId() === d._id"
                class="press inline-flex items-center gap-1.5 rounded-xl border border-gray-200 px-3 py-1.5 text-sm text-gray-600 disabled:opacity-40"
              >
                <i class="ti ti-send" aria-hidden="true"></i>
                រំលឹក
              </button>
              <button
                type="button"
                (click)="check(d)"
                [disabled]="busyId() === d._id"
                class="press inline-flex items-center gap-1.5 rounded-xl border border-gray-200 px-3 py-1.5 text-sm text-gray-600 disabled:opacity-40"
              >
                <i class="ti ti-refresh" aria-hidden="true"></i>
                ពិនិត្យការបង់
              </button>
              <button
                type="button"
                (click)="markPaid(d)"
                [disabled]="busyId() === d._id"
                class="press inline-flex items-center gap-1.5 rounded-xl border border-gray-200 px-3 py-1.5 text-sm text-primary disabled:opacity-40"
              >
                <i class="ti ti-check" aria-hidden="true"></i>
                បានសង
              </button>
              <button
                type="button"
                (click)="toggleKhqr(d)"
                [disabled]="busyId() === d._id"
                class="press inline-flex items-center gap-1.5 rounded-xl border border-gray-200 px-3 py-1.5 text-sm text-gray-600 disabled:opacity-40"
              >
                <i class="ti ti-qrcode" aria-hidden="true"></i>
                KHQR
              </button>
              @if (!d.telegramChatId && d.telegramDeepLink) {
                <button
                  type="button"
                  (click)="copyLink(d)"
                  class="press inline-flex items-center gap-1.5 rounded-xl border border-gray-200 px-3 py-1.5 text-sm text-gray-600"
                >
                  <i class="ti ti-link" aria-hidden="true"></i>
                  ចម្លងតំណ Telegram
                </button>
              }
              <span class="flex-1"></span>
              <a
                [routerLink]="['/debts', d._id, 'edit']"
                aria-label="កែសម្រួល"
                class="press flex h-9 w-9 items-center justify-center rounded-full text-gray-400 hover:bg-gray-50"
              >
                <i class="ti ti-edit text-lg" aria-hidden="true"></i>
              </a>
              <button
                type="button"
                (click)="remove(d)"
                aria-label="លុប"
                class="press flex h-9 w-9 items-center justify-center rounded-full text-gray-300 hover:bg-red-50 hover:text-expense"
              >
                <i class="ti ti-trash text-lg" aria-hidden="true"></i>
              </button>
            </div>
            @if (khqr()?.debtId === d._id) {
              <div class="fade-up mt-3 flex flex-col items-center border-t border-gray-100 pt-4 pb-2">
                <div
                  class="w-[210px] overflow-hidden rounded-xl bg-white"
                  style="box-shadow: 0 0 16px rgba(0,0,0,0.12); font-family: 'Nunito Sans', sans-serif"
                >
                  <div class="flex h-9 items-center px-4" style="background: #e1232e">
                    <span class="text-sm font-semibold italic tracking-widest text-white">KHQR</span>
                  </div>
                  <div class="px-4 pt-2.5">
                    <p class="text-[11px] leading-tight text-black">{{ khqr()!.merchantName }}</p>
                    <p class="text-lg font-semibold leading-snug text-black">
                      {{ khqr()!.amount | money: khqr()!.currency }}
                    </p>
                  </div>
                  <div class="mx-4 border-t border-dashed border-gray-300"></div>
                  <img [src]="khqr()!.qrDataUrl" alt="KHQR" class="w-full px-4 py-2" />
                </div>
                <p class="mt-2.5 text-center text-xs text-gray-500">
                  ស្កេនជាមួយកម្មវិធីធនាគារណាមួយ · QR មានសុពលភាព 24 ម៉ោង
                </p>
                <button
                  type="button"
                  (click)="check(d)"
                  class="press mt-2 inline-flex items-center gap-1.5 rounded-xl border border-gray-200 px-3 py-1.5 text-sm text-gray-600"
                >
                  <i class="ti ti-refresh" aria-hidden="true"></i>
                  ពិនិត្យការបង់
                </button>
              </div>
            }
          }
        </div>
      } @empty {
        @if (!service.loading()) {
          <div class="fade-up mt-10 flex flex-col items-center text-center">
            <div class="flex h-16 w-16 items-center justify-center rounded-full bg-primary-soft">
              <i class="ti ti-users text-3xl text-primary" aria-hidden="true"></i>
            </div>
            <p class="mt-3 text-sm text-gray-500">មិនទាន់មានកំណត់ត្រាបំណុលទេ</p>
            <a
              routerLink="/debts/new"
              class="press mt-4 inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2 text-sm text-white"
            >
              <i class="ti ti-plus" aria-hidden="true"></i>
              បន្ថែមបំណុលដំបូង
            </a>
          </div>
        }
      }
    </div>
  `,
})
export class Debts implements OnInit {
  readonly service = inject(DebtService);

  readonly filter = signal<Filter>('all');
  readonly toast = signal<string | null>(null);
  readonly error = signal<string | null>(null);
  readonly busyId = signal<string | null>(null);
  readonly khqr = signal<({ debtId: string } & DebtKhqr) | null>(null);

  readonly filters: { key: Filter; label: string }[] = [
    { key: 'all', label: 'ទាំងអស់' },
    { key: 'pending', label: 'មិនទាន់សង' },
    { key: 'overdue', label: 'ហួសកំណត់' },
    { key: 'paid', label: 'បានសង' },
  ];

  readonly filtered = computed(() => {
    const debts = this.service.debts();
    switch (this.filter()) {
      case 'pending':
        return debts.filter((d) => d.status === 'pending' && !this.isOverdue(d));
      case 'overdue':
        return debts.filter((d) => this.isOverdue(d));
      case 'paid':
        return debts.filter((d) => d.status === 'paid');
      default:
        return debts;
    }
  });

  ngOnInit(): void {
    void this.run(() => this.service.load());
  }

  countFor(filter: Filter): number {
    const debts = this.service.debts();
    if (filter === 'all') return debts.length;
    if (filter === 'paid') return debts.filter((d) => d.status === 'paid').length;
    if (filter === 'overdue') return debts.filter((d) => this.isOverdue(d)).length;
    return debts.filter((d) => d.status === 'pending' && !this.isOverdue(d)).length;
  }

  isOverdue(d: Debt): boolean {
    return d.status === 'pending' && d.dueDate < todayIso();
  }

  statusLabel(d: Debt): string {
    if (d.status === 'paid') return 'បានសង';
    return this.isOverdue(d) ? 'ហួសកំណត់' : 'មិនទាន់សង';
  }

  dueText(d: Debt): string {
    const days = Math.round(
      (new Date(d.dueDate).getTime() - new Date(todayIso()).getTime()) / 86_400_000,
    );
    if (d.status === 'paid') return 'រួចរាល់';
    if (days < 0) return `ហួស ${-days} ថ្ងៃ`;
    if (days === 0) return 'ថ្ងៃនេះ';
    return `នៅសល់ ${days} ថ្ងៃ`;
  }

  formatDate(iso: string): string {
    const d = new Date(iso);
    return `${d.getDate()} ${KHMER_MONTHS[d.getMonth()]} ${d.getFullYear()}`;
  }

  initials(name: string): string {
    return name
      .split(/\s+/)
      .slice(0, 2)
      .map((p) => p.charAt(0).toUpperCase())
      .join('');
  }

  toggleKhqr(d: Debt): void {
    if (this.khqr()?.debtId === d._id) {
      this.khqr.set(null);
      return;
    }
    void this.run(async () => {
      this.busyId.set(d._id);
      const result = await this.service.getKhqr(d._id);
      this.khqr.set({ debtId: d._id, ...result });
    });
  }

  remind(d: Debt): void {
    void this.run(async () => {
      this.busyId.set(d._id);
      const res = await this.service.remind(d._id);
      this.toast.set(
        res.khqrIncluded
          ? `បានផ្ញើការរំលឹកជាមួយ KHQR ទៅ ${d.borrowerName} ✓`
          : `បានផ្ញើការរំលឹកទៅ ${d.borrowerName} ✓`,
      );
    });
  }

  check(d: Debt): void {
    void this.run(async () => {
      this.busyId.set(d._id);
      const res = await this.service.checkPayment(d._id);
      this.toast.set(
        res.status === 'paid'
          ? `${d.borrowerName} បានសងរួចហើយ ✓`
          : 'មិនទាន់មានការបង់ប្រាក់ទេ',
      );
    });
  }

  markPaid(d: Debt): void {
    void this.run(async () => {
      this.busyId.set(d._id);
      await this.service.markPaid(d._id);
      this.toast.set(`បានកត់ត្រា ${d.borrowerName} ថាបានសងរួច ✓`);
    });
  }

  remove(d: Debt): void {
    if (!confirm(`លុបបំណុលរបស់ ${d.borrowerName} មែនទេ?`)) return;
    void this.run(() => this.service.delete(d._id));
  }

  async copyLink(d: Debt): Promise<void> {
    if (!d.telegramDeepLink) return;
    await navigator.clipboard.writeText(d.telegramDeepLink);
    this.toast.set('បានចម្លងតំណ — ផ្ញើទៅអ្នកខ្ចីដើម្បីភ្ជាប់ Telegram');
  }

  private async run(fn: () => Promise<unknown>): Promise<void> {
    this.error.set(null);
    this.toast.set(null);
    try {
      await fn();
    } catch (err) {
      this.error.set(apiErrorMessage(err));
    } finally {
      this.busyId.set(null);
    }
  }
}

function todayIso(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
