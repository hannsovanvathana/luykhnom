import { Component, OnInit, inject, signal, ChangeDetectionStrategy } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { ApiService } from '../../core/api.service';
import { TelegramService } from '../../core/telegram.service';
import { Currency } from '../../core/models';
import { formatMinor, toMinor } from '../../core/money';

/** Full page: /debts/:id/pay — record a payment against a debt, with an optional receipt photo. */
@Component({
  selector: 'app-debt-pay',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule],
  template: `
    <header class="ah">
      <button class="ah__back" (click)="back()" aria-label="back">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" width="20" height="20"><polyline points="15 18 9 12 15 6"/></svg>
      </button>
      <h1 class="ah__title">កត់ត្រាការសង</h1>
      <span style="width:40px"></span>
    </header>

    @if (loaded()) {
      <div class="form-group">
        <label>ចំនួនទឹកប្រាក់ ({{ currency }})</label>
        <input class="field money" type="number" inputmode="decimal" [(ngModel)]="payAmount" [max]="remainingMajor" [step]="currency === 'USD' ? 0.01 : 1" placeholder="0" />
        <div class="remaining">នៅសល់ {{ format(remainingMinor, currency) }}</div>
      </div>

      <div class="form-group">
        <label>ភ្ជាប់វិក្កយបត្រ (មិនបង្ខំ)</label>
        <input class="field file-field" type="file" accept="image/*" (change)="onFileSelected($event)" />
      </div>

      @if (err()) { <p class="err">{{ err() }}</p> }

      <button class="save" [disabled]="payAmount <= 0 || busy()" (click)="pay()">
        {{ busy() ? 'កំពុងកត់ត្រា…' : 'បញ្ជាក់ការសង' }}
      </button>
    } @else {
      <p class="muted">កំពុងផ្ទុក…</p>
    }
  `,
  styles: [`
    :host { display:block; padding:var(--space-4); max-width:600px; margin:0 auto; width:100%; }
    .ah { display:flex; align-items:center; justify-content:space-between; margin-bottom:var(--space-4); }
    .ah__title { font-size:17px; font-weight:600; }
    .ah__back {
      display:flex; align-items:center; justify-content:center; width:40px; height:40px;
      border:0.5px solid var(--hairline); background:var(--surface); border-radius:50%;
      color:var(--text); cursor:pointer; transition:background .15s ease, transform .12s ease;
    }
    .ah__back:active { transform:scale(0.94); background:var(--bg); }

    .form-group { margin-bottom:var(--space-4); }
    .form-group label { display:block; font-size:12.5px; color:var(--text-muted); margin-bottom:var(--space-2); }
    .file-field { font-size:14px; padding:10px; }
    .remaining { color:var(--text-muted); font-size:12px; margin-top:5px; }
    .err { color:var(--danger); font-size:13px; margin:0 0 var(--space-2); }
    .muted { color:var(--text-muted); text-align:center; padding:var(--space-6) 0; }

    .save {
      width:100%; margin-top:var(--space-5); background:var(--accent); color:var(--accent-text);
      border:none; border-radius:var(--radius-md); padding:15px; font-size:15px; font-weight:600;
      cursor:pointer; font-family:var(--font-app); transition:opacity 0.15s;
    }
    .save:disabled { opacity:0.45; cursor:not-allowed; }
  `],
})
export class DebtPayComponent implements OnInit {
  private api = inject(ApiService);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private tg = inject(TelegramService);

  private id = Number(this.route.snapshot.paramMap.get('id'));
  protected loaded = signal(false);
  protected busy = signal(false);
  protected err = signal<string | null>(null);

  protected payAmount = 0;
  protected currency: Currency = 'KHR';
  protected receiptBase64 = '';
  protected remainingMinor = 0;
  protected remainingMajor = 0;
  protected format = formatMinor;

  ngOnInit(): void {
    this.api.getDebt(this.id).subscribe({
      next: (det) => {
        this.currency = det.debt.remaining.currency;
        this.remainingMinor = det.debt.remaining.amountMinor;
        this.remainingMajor = this.currency === 'USD' ? this.remainingMinor / 100 : this.remainingMinor;
        this.loaded.set(true);
      },
      error: () => {},
    });
  }

  back(): void {
    this.router.navigate(['/debts', this.id]);
  }

  onFileSelected(e: Event): void {
    const input = e.target as HTMLInputElement;
    if (input.files && input.files.length > 0) {
      const file = input.files[0];
      const reader = new FileReader();
      reader.onload = () => {
        const res = reader.result as string;
        this.receiptBase64 = res.split(',')[1];
      };
      reader.readAsDataURL(file);
    } else {
      this.receiptBase64 = '';
    }
  }

  async pay(): Promise<void> {
    if (this.payAmount <= 0 || this.busy()) return;
    const amountMinor = toMinor(this.payAmount, this.currency);
    if (amountMinor > this.remainingMinor) {
      this.err.set('ចំនួនសងលើសសមតុល្យដែលនៅសល់');
      return;
    }
    if (!(await this.tg.confirm(`បញ្ជាក់ការសង ${formatMinor(amountMinor, this.currency)}?`))) return;
    this.busy.set(true);
    this.err.set(null);

    const payload = {
      amountMinor,
      currency: this.currency,
      note: 'សងប្រាក់',
    };

    const request$ = this.receiptBase64
      ? this.api.submitProof(this.id, { ...payload, receiptImageBase64: this.receiptBase64 })
      : this.api.recordPayment(this.id, payload);

    request$.subscribe({
      next: () => { this.busy.set(false); this.tg.haptic(); this.back(); },
      error: (e) => { this.busy.set(false); this.err.set(e?.error?.error || 'កត់ត្រាមិនបាន'); },
    });
  }
}
