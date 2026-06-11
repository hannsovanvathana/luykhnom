import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Currency } from '../../core/models/transaction.model';
import { apiErrorMessage } from '../../core/services/auth.service';
import { DebtService } from '../../core/services/debt.service';

@Component({
  selector: 'app-debt-form',
  imports: [RouterLink],
  template: `
    <header class="fade-up flex items-center gap-3">
      <a
        routerLink="/debts"
        aria-label="ត្រឡប់ក្រោយ"
        class="press flex h-10 w-10 items-center justify-center rounded-full border border-gray-200 bg-white text-gray-600"
      >
        <i class="ti ti-arrow-left text-lg" aria-hidden="true"></i>
      </a>
      <h1 class="text-xl font-semibold">{{ editId() ? 'កែសម្រួលបំណុល' : 'បន្ថែមបំណុល' }}</h1>
    </header>

    <div class="fade-up mx-auto mt-5 max-w-md" style="animation-delay: 60ms">
      <form class="rounded-2xl border border-gray-100 bg-white p-5" (submit)="save($event)">
        <label for="borrower" class="text-sm text-gray-500">ឈ្មោះអ្នកខ្ចី</label>
        <input
          id="borrower"
          type="text"
          placeholder="ឧ. Dara"
          [value]="borrowerName()"
          (input)="borrowerName.set($any($event.target).value)"
          class="mt-1.5 h-12 w-full rounded-xl border border-gray-200 px-3 outline-none focus:border-primary focus:ring-2 focus:ring-primary/20"
        />

        <label for="amount" class="mt-4 block text-sm text-gray-500">ចំនួនទឹកប្រាក់</label>
        <div class="mt-1.5 flex items-center gap-3">
          <input
            id="amount"
            type="text"
            inputmode="decimal"
            placeholder="0.00"
            [value]="amount()"
            (input)="amount.set($any($event.target).value)"
            class="h-12 w-full rounded-xl border border-gray-200 px-3 text-lg font-semibold outline-none focus:border-primary focus:ring-2 focus:ring-primary/20"
          />
          <div class="flex rounded-xl border border-gray-200 p-1">
            <button
              type="button"
              (click)="currency.set('USD')"
              class="press rounded-lg px-3 py-1.5 text-sm font-medium"
              [class.bg-primary]="currency() === 'USD'"
              [class.text-white]="currency() === 'USD'"
              [class.text-gray-500]="currency() !== 'USD'"
            >
              $
            </button>
            <button
              type="button"
              (click)="currency.set('KHR')"
              class="press rounded-lg px-3 py-1.5 text-sm font-medium"
              [class.bg-primary]="currency() === 'KHR'"
              [class.text-white]="currency() === 'KHR'"
              [class.text-gray-500]="currency() !== 'KHR'"
            >
              ៛
            </button>
          </div>
        </div>

        <label for="due" class="mt-4 block text-sm text-gray-500">ថ្ងៃកំណត់សង</label>
        <input
          id="due"
          type="date"
          [value]="dueDate()"
          (change)="dueDate.set($any($event.target).value)"
          class="mt-1.5 h-12 w-full rounded-xl border border-gray-200 px-3 outline-none focus:border-primary"
        />

        <label for="note" class="mt-4 block text-sm text-gray-500">ចំណាំ (ស្រេចចិត្ត)</label>
        <input
          id="note"
          type="text"
          placeholder="ឧ. ខ្ចីសម្រាប់ជួសជុលម៉ូតូ"
          [value]="note()"
          (input)="note.set($any($event.target).value)"
          class="mt-1.5 h-12 w-full rounded-xl border border-gray-200 px-3 outline-none focus:border-primary"
        />

        <label for="chatid" class="mt-4 block text-sm text-gray-500">
          Telegram chat ID (ស្រេចចិត្ត)
        </label>
        <input
          id="chatid"
          type="text"
          placeholder="ទុកទទេ ប្រសិនបើប្រើតំណភ្ជាប់"
          [value]="telegramChatId()"
          (input)="telegramChatId.set($any($event.target).value)"
          class="mt-1.5 h-12 w-full rounded-xl border border-gray-200 px-3 outline-none focus:border-primary"
        />
        <p class="mt-1 text-xs text-gray-400">
          ងាយជាង៖ រក្សាទុក រួចចម្លង "តំណ Telegram" ពីបញ្ជី ហើយផ្ញើទៅអ្នកខ្ចី
        </p>

        @if (error()) {
          <p class="mt-4 rounded-xl bg-red-50 px-3 py-2 text-sm text-expense">{{ error() }}</p>
        }

        <button
          type="submit"
          [disabled]="!valid() || busy()"
          class="press mt-6 w-full rounded-xl bg-primary py-3.5 font-medium text-white disabled:cursor-not-allowed disabled:bg-gray-200 disabled:text-gray-400"
        >
          <i class="ti ti-check mr-1" aria-hidden="true"></i>
          {{ editId() ? 'រក្សាទុកការកែប្រែ' : 'រក្សាទុក' }}
        </button>
      </form>
    </div>
  `,
})
export class DebtForm implements OnInit {
  private readonly service = inject(DebtService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);

  readonly editId = signal<string | null>(null);
  readonly borrowerName = signal('');
  readonly amount = signal('');
  readonly currency = signal<Currency>('USD');
  readonly dueDate = signal('');
  readonly note = signal('');
  readonly telegramChatId = signal('');
  readonly error = signal<string | null>(null);
  readonly busy = signal(false);

  readonly valid = computed(() => {
    const value = parseFloat(this.amount());
    return (
      this.borrowerName().trim().length > 0 &&
      Number.isFinite(value) &&
      value > 0 &&
      /^\d{4}-\d{2}-\d{2}$/.test(this.dueDate())
    );
  });

  async ngOnInit(): Promise<void> {
    const id = this.route.snapshot.paramMap.get('id');
    if (!id) return;
    this.editId.set(id);
    if (this.service.debts().length === 0) {
      try {
        await this.service.load();
      } catch (err) {
        this.error.set(apiErrorMessage(err));
        return;
      }
    }
    const debt = this.service.byId(id);
    if (debt) {
      this.borrowerName.set(debt.borrowerName);
      this.amount.set(String(debt.amount));
      this.currency.set(debt.currency);
      this.dueDate.set(debt.dueDate);
      this.note.set(debt.note ?? '');
      this.telegramChatId.set(debt.telegramChatId ?? '');
    }
  }

  async save(event: Event): Promise<void> {
    event.preventDefault();
    if (!this.valid()) return;
    this.error.set(null);
    this.busy.set(true);
    const input = {
      borrowerName: this.borrowerName().trim(),
      amount: parseFloat(this.amount()),
      currency: this.currency(),
      dueDate: this.dueDate(),
      note: this.note().trim() || undefined,
      telegramChatId: this.telegramChatId().trim() || undefined,
    };
    try {
      if (this.editId()) {
        await this.service.update(this.editId()!, input);
      } else {
        await this.service.create(input);
      }
      await this.router.navigateByUrl('/debts');
    } catch (err) {
      this.error.set(apiErrorMessage(err));
    } finally {
      this.busy.set(false);
    }
  }
}
