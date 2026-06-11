import { Component, computed, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { Currency, TransactionType } from '../../core/models/transaction.model';
import { AuthService, apiErrorMessage } from '../../core/services/auth.service';
import { TransactionStore } from '../../core/services/transaction-store';
import { UploadService } from '../../core/services/upload.service';
import { compressImage } from '../../shared/image';

@Component({
  selector: 'app-add-transaction',
  imports: [RouterLink],
  template: `
    <header class="fade-up flex items-center gap-3">
      <a
        routerLink="/dashboard"
        aria-label="ត្រឡប់ក្រោយ"
        class="press flex h-10 w-10 items-center justify-center rounded-full border border-gray-200 bg-white text-gray-600"
      >
        <i class="ti ti-arrow-left text-lg" aria-hidden="true"></i>
      </a>
      <h1 class="text-xl font-semibold">បន្ថែមប្រតិបត្តិការ</h1>
    </header>

    <div class="fade-up mx-auto mt-5 max-w-md" style="animation-delay: 60ms">
      <div class="grid grid-cols-2 gap-2 rounded-2xl border border-gray-100 bg-white p-1.5">
        <button
          type="button"
          (click)="setType('expense')"
          class="press rounded-xl py-2.5 text-sm font-medium"
          [class.bg-expense]="type() === 'expense'"
          [class.text-white]="type() === 'expense'"
          [class.text-gray-500]="type() !== 'expense'"
        >
          <i class="ti ti-trending-down mr-1" aria-hidden="true"></i>
          ចំណាយ
        </button>
        <button
          type="button"
          (click)="setType('income')"
          class="press rounded-xl py-2.5 text-sm font-medium"
          [class.bg-income]="type() === 'income'"
          [class.text-white]="type() === 'income'"
          [class.text-gray-500]="type() !== 'income'"
        >
          <i class="ti ti-trending-up mr-1" aria-hidden="true"></i>
          ចំណូល
        </button>
      </div>

      <div class="mt-4 rounded-2xl border border-gray-100 bg-white p-5">
        <label for="amount" class="text-sm text-gray-500">ចំនួនទឹកប្រាក់</label>
        <div class="mt-2 flex items-center gap-3">
          <input
            id="amount"
            type="text"
            inputmode="decimal"
            placeholder="0.00"
            autocomplete="off"
            [value]="amount()"
            (input)="onAmount($event)"
            class="h-14 w-full rounded-xl border border-gray-200 px-4 text-2xl font-semibold outline-none focus:border-primary focus:ring-2 focus:ring-primary/20"
          />
          <div class="flex rounded-xl border border-gray-200 p-1">
            <button
              type="button"
              (click)="currency.set('USD')"
              class="press rounded-lg px-3 py-2 text-sm font-medium"
              [class.bg-primary]="currency() === 'USD'"
              [class.text-white]="currency() === 'USD'"
              [class.text-gray-500]="currency() !== 'USD'"
            >
              $
            </button>
            <button
              type="button"
              (click)="currency.set('KHR')"
              class="press rounded-lg px-3 py-2 text-sm font-medium"
              [class.bg-primary]="currency() === 'KHR'"
              [class.text-white]="currency() === 'KHR'"
              [class.text-gray-500]="currency() !== 'KHR'"
            >
              ៛
            </button>
          </div>
        </div>

        <p class="mt-5 text-sm text-gray-500">ប្រភេទ</p>
        <div class="mt-2 grid grid-cols-4 gap-2">
          @for (c of filteredCategories(); track c.id) {
            <button
              type="button"
              (click)="categoryId.set(c.id)"
              class="press flex flex-col items-center gap-1 rounded-xl border py-3"
              [class.border-primary]="categoryId() === c.id"
              [class.bg-primary-soft]="categoryId() === c.id"
              [class.border-gray-100]="categoryId() !== c.id"
            >
              <i
                class="ti ti-{{ c.icon }} text-xl"
                [class.text-primary]="categoryId() === c.id"
                [class.text-gray-500]="categoryId() !== c.id"
                aria-hidden="true"
              ></i>
              <span class="text-[11px] leading-tight text-gray-600">{{ c.nameKh }}</span>
            </button>
          }
        </div>

        @if (auth.isLoggedIn()) {
          <p class="mt-5 text-sm text-gray-500">បង្កាន់ដៃ (ស្រេចចិត្ត)</p>
          @if (photoPreview()) {
            <div class="relative mt-2 inline-block">
              <img
                [src]="photoPreview()"
                alt="បង្កាន់ដៃ"
                class="h-24 w-24 rounded-xl border border-gray-200 object-cover"
              />
              <button
                type="button"
                (click)="removePhoto()"
                aria-label="លុបរូបភាព"
                class="press absolute -right-2 -top-2 flex h-7 w-7 items-center justify-center rounded-full border border-gray-200 bg-white text-gray-500"
              >
                <i class="ti ti-x text-sm" aria-hidden="true"></i>
              </button>
            </div>
          } @else {
            <label
              class="press mt-2 inline-flex cursor-pointer items-center gap-2 rounded-xl border border-dashed border-gray-300 px-4 py-3 text-sm text-gray-500"
            >
              <i class="ti ti-camera text-lg" aria-hidden="true"></i>
              ថតរូប ឬជ្រើសរើស
              <input
                type="file"
                accept="image/*"
                capture="environment"
                class="hidden"
                (change)="onPhoto($event)"
              />
            </label>
          }
        }

        <div class="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label for="date" class="text-sm text-gray-500">កាលបរិច្ឆេទ</label>
            <input
              id="date"
              type="date"
              [value]="date()"
              (change)="onDate($event)"
              class="mt-2 h-12 w-full rounded-xl border border-gray-200 px-3 outline-none focus:border-primary"
            />
          </div>
          <div>
            <label for="note" class="text-sm text-gray-500">ចំណាំ (ស្រេចចិត្ត)</label>
            <input
              id="note"
              type="text"
              placeholder="ឧ. កាហ្វេជាមួយមិត្ត"
              [value]="note()"
              (input)="onNote($event)"
              class="mt-2 h-12 w-full rounded-xl border border-gray-200 px-3 outline-none focus:border-primary"
            />
          </div>
        </div>

        @if (error()) {
          <p class="mt-4 rounded-xl bg-red-50 px-3 py-2 text-sm text-expense">{{ error() }}</p>
        }

        <button
          type="button"
          (click)="save()"
          [disabled]="!valid() || busy()"
          class="press mt-6 w-full rounded-xl bg-primary py-3.5 font-medium text-white disabled:cursor-not-allowed disabled:bg-gray-200 disabled:text-gray-400"
        >
          @if (busy()) {
            កំពុងរក្សាទុក…
          } @else {
            <i class="ti ti-check mr-1" aria-hidden="true"></i>
            រក្សាទុក
          }
        </button>
      </div>
    </div>
  `,
})
export class AddTransaction {
  private readonly store = inject(TransactionStore);
  private readonly router = inject(Router);
  private readonly uploads = inject(UploadService);
  readonly auth = inject(AuthService);

  readonly type = signal<TransactionType>('expense');
  readonly amount = signal('');
  readonly currency = signal<Currency>('USD');
  readonly categoryId = signal<string | null>(null);
  readonly date = signal(todayIso());
  readonly note = signal('');
  readonly photo = signal<Blob | null>(null);
  readonly photoPreview = signal<string | null>(null);
  readonly busy = signal(false);
  readonly error = signal<string | null>(null);

  readonly filteredCategories = computed(() =>
    this.store.categories().filter((c) => c.type === this.type()),
  );

  readonly valid = computed(() => {
    const value = parseFloat(this.amount());
    return Number.isFinite(value) && value > 0 && this.categoryId() !== null;
  });

  setType(type: TransactionType): void {
    this.type.set(type);
    this.categoryId.set(null);
  }

  onAmount(event: Event): void {
    this.amount.set((event.target as HTMLInputElement).value);
  }

  onDate(event: Event): void {
    this.date.set((event.target as HTMLInputElement).value);
  }

  onNote(event: Event): void {
    this.note.set((event.target as HTMLInputElement).value);
  }

  async onPhoto(event: Event): Promise<void> {
    const file = (event.target as HTMLInputElement).files?.[0];
    if (!file) return;
    try {
      const compressed = await compressImage(file);
      this.photo.set(compressed);
      if (this.photoPreview()) URL.revokeObjectURL(this.photoPreview()!);
      this.photoPreview.set(URL.createObjectURL(compressed));
    } catch {
      this.error.set('មិនអាចដំណើរការរូបភាពនេះបានទេ');
    }
  }

  removePhoto(): void {
    this.photo.set(null);
    if (this.photoPreview()) URL.revokeObjectURL(this.photoPreview()!);
    this.photoPreview.set(null);
  }

  async save(): Promise<void> {
    if (!this.valid() || this.busy()) return;
    this.error.set(null);
    this.busy.set(true);
    try {
      let receiptKey: string | undefined;
      if (this.photo() && this.auth.isLoggedIn()) {
        receiptKey = (await this.uploads.uploadImage(this.photo()!)).key;
      }
      await this.store.add({
        type: this.type(),
        amount: parseFloat(this.amount()),
        currency: this.currency(),
        categoryId: this.categoryId()!,
        date: this.date(),
        note: this.note().trim() || undefined,
        receiptKey,
      });
      await this.router.navigateByUrl('/dashboard');
    } catch (err) {
      this.error.set(apiErrorMessage(err));
    } finally {
      this.busy.set(false);
    }
  }
}

function todayIso(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
