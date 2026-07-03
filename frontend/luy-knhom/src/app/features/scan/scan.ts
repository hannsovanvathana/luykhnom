import { Component, inject, signal, OnInit, ChangeDetectionStrategy, computed } from '@angular/core';
import { Router } from '@angular/router';
import { ApiService } from '../../core/api.service';
import { ReceiptParsedResult, PersonDto, CreateTransaction, Currency } from '../../core/models';
import { formatMinor } from '../../core/money';
import { CommonModule } from '@angular/common';

@Component({
  selector: 'app-scan',
  standalone: true,
  imports: [CommonModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <header class="app-bar">
      <button class="icon-btn ah__back" type="button" (click)="goBack()" aria-label="ត្រលប់ក្រោយ">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" width="20" height="20"><polyline points="15 18 9 12 15 6"/></svg>
      </button>
      <h1 class="app-bar__title">ស្កែនវិក្កយបត្រ</h1>
      <div class="app-bar__spacer"></div>
    </header>

    <div style="padding: var(--space-4);">
      @if (loading()) {
        <div class="card card--pad" style="text-align: center; margin-top: 24px;">
          <div style="padding: 40px 0;">
            <div class="skeleton" style="width: 64px; height: 64px; border-radius: 50%; margin: 0 auto 16px;"></div>
            <h2 style="font-size: 18px; margin-bottom: 8px;">កំពុងវិភាគ...</h2>
            <p style="color: var(--text-muted); font-size: 14px;">AI កំពុងអានវិក្កយបត្ររបស់អ្នក</p>
          </div>
        </div>
      } @else if (parsed()) {
        <div class="card card--pad" style="margin-top: 16px;">
          <h2 style="font-size: 18px; font-weight: 600; text-align: center; margin-bottom: 4px;">{{ parsed()!.merchantName }}</h2>
          <p style="text-align: center; color: var(--text-muted); margin-bottom: 4px; font-size: 14px;">សរុប៖ {{ formatValue(parsed()!.totalAmountMinor, parsed()!.currency) }}</p>
          @if (parsed()!.suggestedCategory) {
            <p style="text-align: center; margin-bottom: 16px;">
              <span class="cat-chip">{{ parsed()!.suggestedCategory }}</span>
            </p>
          } @else {
            <div style="margin-bottom: 12px;"></div>
          }

          <div style="display: flex; flex-direction: column; gap: 8px; margin-bottom: 16px;">
            @for (item of parsed()!.items; track $index) {
              <div class="item-row">
                <div style="flex: 1;">
                  <div style="font-weight: 500; font-size: 15px;">{{ item.name }}</div>
                  <div style="color: var(--text-muted); font-size: 13px;">{{ formatValue(item.priceMinor, parsed()!.currency) }}</div>
                </div>
                <select class="person-select" (change)="assignItem($index, $event)">
                  <option value="">ខ្ញុំ (ខ្លួនឯង)</option>
                  @for (p of persons(); track p.id) {
                    <option [value]="p.id">{{ p.name }}</option>
                  }
                </select>
              </div>
            }
          </div>
          
          <button class="btn btn--primary" style="width: 100%;" (click)="saveData()" [disabled]="saving()">
            {{ saving() ? 'កំពុងរក្សាទុក...' : 'រក្សាទុក និងចែកលុយ' }}
          </button>
        </div>
      } @else {
        <div class="card card--pad" style="text-align: center; margin-top: 24px;">
          <div style="padding: 20px 0;">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" width="64" height="64" style="margin: 0 auto 16px; color: var(--accent);"><path d="M4 14.899A7 7 0 1 1 15.71 8h1.79a4.5 4.5 0 0 1 2.5 8.242"/><path d="M12 12v9"/><path d="m8 17 4-4 4 4"/></svg>
            <h2 style="font-size: 18px; margin-bottom: 12px;">ថតរូបវិក្កយបត្រ</h2>
            <p style="color: var(--text-muted); font-size: 14px; margin-bottom: 24px;">ប្រព័ន្ធ AI នឹងទាញយកទិន្នន័យ (ហាង, លុយសរុប, ប្រភេទ) ដោយស្វ័យប្រវត្តិ។</p>
            
            <div class="scan-actions">
              <label class="btn btn--primary scan-btn">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" width="20" height="20"><path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z"/><circle cx="12" cy="13" r="3"/></svg>
                <span>ថតរូបវិក្កយបត្រ</span>
                <input type="file" accept="image/*" capture="environment" (change)="onFileSelected($event)">
              </label>
              <label class="btn btn--ghost scan-btn">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" width="20" height="20"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.6-3.6a2 2 0 0 0-2.8 0L6 20"/></svg>
                <span>ជ្រើសរូបពីឧបករណ៍</span>
                <input type="file" accept="image/*" (change)="onFileSelected($event)">
              </label>
            </div>
          </div>
        </div>
      }

      @if (error()) {
        <div style="margin-top: 16px; padding: 12px; background: var(--danger-soft); color: var(--danger); border-radius: var(--radius-md); text-align: center; font-size: 14px;">
          {{ error() }}
        </div>
      }
    </div>
  `,
  styles: [`
    :host { display:block; max-width:600px; margin:0 auto; width:100%; }
    .scan-actions { display: flex; flex-direction: column; gap: var(--space-3); }
    .scan-btn { display: flex; align-items: center; justify-content: center; gap: 8px; cursor: pointer; }
    .scan-btn input { display: none; }
    .item-row { display: flex; align-items: center; background: var(--bg); padding: 12px; border-radius: var(--radius-sm); border: 0.5px solid var(--hairline); }
    .cat-chip { display: inline-block; padding: 4px 12px; border-radius: 999px; background: var(--bg); border: 0.5px solid var(--hairline); font-size: 13px; color: var(--text-muted); }
    .person-select { background: var(--surface); border: 1px solid var(--hairline); border-radius: var(--radius-sm); padding: 8px; font-family: var(--font-app); max-width: 130px; }
  `]
})
export class ScanComponent implements OnInit {
  private router = inject(Router);
  private api = inject(ApiService);

  loading = signal(false);
  saving = signal(false);
  error = signal('');
  parsed = signal<ReceiptParsedResult | null>(null);
  persons = signal<PersonDto[]>([]);
  
  // Store who each item is assigned to (index -> personId or null)
  assignments = signal<Record<number, number | null>>({});

  /** The compressed receipt image (no data-URL prefix), kept to attach after saving. */
  private imageBase64: string | null = null;

  ngOnInit() {
    this.api.listPersons().subscribe({ next: ps => this.persons.set(ps), error: () => {} });
  }

  goBack(): void {
    this.router.navigate(['/']);
  }
  
  formatValue(minor: number, currency: string) {
    return formatMinor(minor, currency as Currency);
  }

  assignItem(index: number, event: Event) {
    const val = (event.target as HTMLSelectElement).value;
    const current = this.assignments();
    this.assignments.set({
      ...current,
      [index]: val ? parseInt(val, 10) : null
    });
  }

  async saveData() {
    const data = this.parsed();
    if (!data) return;
    this.saving.set(true);

    try {
      // Create main transaction (the total amount you paid)
      const txDto: CreateTransaction = {
        type: 'Expense',
        amountMinor: data.totalAmountMinor,
        currency: data.currency,
        categoryId: data.suggestedCategoryId ?? null, // AI's pick from the receipt; editable after save
        note: data.merchantName,
        occurredAt: new Date().toISOString()
      };
      
      const createdTx = await this.api.createTransaction(txDto).toPromise();

      // Keep the receipt photo with the transaction — best-effort, never blocks saving.
      if (this.imageBase64 && createdTx) {
        await this.api.uploadTransactionImage(createdTx.id, this.imageBase64).toPromise().catch(() => {});
      }

      // Create debts for assigned items
      const assign = this.assignments();
      for (let i = 0; i < data.items.length; i++) {
        const pId = assign[i];
        if (pId) {
          const item = data.items[i];
          const debtDto = {
            personId: pId,
            direction: 'Receivable' as const,
            principalMinor: item.priceMinor,
            currency: data.currency,
            note: `${item.name} (${data.merchantName})`,
            dueDate: null
          };
          await this.api.createDebt(debtDto).toPromise();
        }
      }
      
      if ((window as any).Telegram?.WebApp?.HapticFeedback) {
        (window as any).Telegram.WebApp.HapticFeedback.notificationOccurred('success');
      }
      this.router.navigate(['/edit', createdTx!.id]);
    } catch (e) {
      this.error.set('មានបញ្ហាក្នុងការរក្សាទុក។');
      this.saving.set(false);
    }
  }

  async onFileSelected(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;

    this.loading.set(true);
    this.error.set('');

    try {
      const base64 = await this.compressImage(file);
      const cleanBase64 = base64.split(',')[1];
      this.imageBase64 = cleanBase64;

      this.api.scanReceiptItems(cleanBase64).subscribe({
        next: (dto) => {
          this.parsed.set(dto);
          this.loading.set(false);
        },
        error: (e) => {
          this.error.set('មិនអាចអានវិក្កយបត្របានទេ។');
          this.loading.set(false);
        }
      });
    } catch (e) {
      this.error.set('មានបញ្ហាក្នុងការដំណើរការរូបភាព។');
      this.loading.set(false);
    }
  }

  /** Keep receipts sharp for the AI: small text needs ≥1600px. The server
   *  re-compresses the stored copy to its own policy, so upload size is fine. */
  private compressImage(file: File): Promise<string> {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.readAsDataURL(file);
      reader.onload = (event) => {
        const img = new Image();
        img.src = event.target?.result as string;
        img.onload = () => {
          const canvas = document.createElement('canvas');
          let width = img.width;
          let height = img.height;
          const maxDim = 1600;
          if (width > height && width > maxDim) {
            height *= maxDim / width;
            width = maxDim;
          } else if (height > maxDim) {
            width *= maxDim / height;
            height = maxDim;
          }
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          ctx?.drawImage(img, 0, 0, width, height);
          resolve(canvas.toDataURL('image/jpeg', 0.85));
        };
        img.onerror = (e) => reject(e);
      };
      reader.onerror = (e) => reject(e);
    });
  }
}
