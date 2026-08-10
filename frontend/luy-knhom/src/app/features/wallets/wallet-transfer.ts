import { Component, OnInit, inject, signal, ChangeDetectionStrategy } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { ApiService } from '../../core/api.service';
import { TelegramService } from '../../core/telegram.service';
import { Currency, WalletDto } from '../../core/models';
import { formatMinor, toMinor } from '../../core/money';

/** Full page: /wallets/transfer — move money between two of the user's wallets. */
@Component({
  selector: 'app-wallet-transfer',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule],
  template: `
    <header class="ah">
      <button class="ah__back" (click)="back()" aria-label="back">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" width="20" height="20"><polyline points="15 18 9 12 15 6"/></svg>
      </button>
      <h1 class="ah__title">ផ្ទេរប្រាក់</h1>
      <span style="width:40px"></span>
    </header>

    <div class="form-group">
      <label>ពីកាបូប</label>
      <select class="field" [(ngModel)]="tFrom">
        @for (w of wallets(); track w.id) { <option [value]="w.id">{{ w.name }}</option> }
      </select>
    </div>
    <div class="form-group">
      <label>ទៅកាបូប</label>
      <select class="field" [(ngModel)]="tTo">
        @for (w of wallets(); track w.id) { <option [value]="w.id">{{ w.name }}</option> }
      </select>
    </div>
    <div class="form-group">
      <label>ចំនួន</label>
      <div class="input-with-cur">
        <input class="field" type="number" inputmode="decimal" [(ngModel)]="tAmount" placeholder="0" />
        <select class="field cur-select" [(ngModel)]="tCurrency">
          <option value="KHR">KHR</option>
          <option value="USD">USD</option>
        </select>
      </div>
      <div class="available">មានក្នុងកាបូប: {{ formatMinor(sourceBalance(), tCurrency) }}</div>
    </div>

    @if (err()) { <p class="err">{{ err() }}</p> }

    <button class="save" [disabled]="tAmount <= 0 || busy()" (click)="transfer()">
      {{ busy() ? 'កំពុងផ្ទេរ…' : 'ផ្ទេរ' }}
    </button>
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
    .input-with-cur { display:flex; gap:var(--space-2); }
    .cur-select { width:84px; flex-shrink:0; }
    .available { color:var(--text-muted); font-size:12px; margin-top:5px; }
    .err { color:var(--danger); font-size:13px; margin:0 0 var(--space-2); }

    .save {
      width:100%; margin-top:var(--space-5); background:var(--accent); color:var(--accent-text);
      border:none; border-radius:var(--radius-md); padding:15px; font-size:15px; font-weight:600;
      cursor:pointer; font-family:var(--font-app); transition:opacity 0.15s;
    }
    .save:disabled { opacity:0.45; cursor:not-allowed; }
  `],
})
export class WalletTransferComponent implements OnInit {
  private api = inject(ApiService);
  private router = inject(Router);
  private tg = inject(TelegramService);

  protected wallets = signal<WalletDto[]>([]);
  protected tFrom: number | null = null;
  protected tTo: number | null = null;
  protected tAmount = 0;
  protected tCurrency: Currency = 'KHR';
  protected busy = signal(false);
  protected err = signal<string | null>(null);
  protected formatMinor = formatMinor;

  protected sourceBalance(): number {
    const wallet = this.wallets().find((w) => w.id === Number(this.tFrom));
    return wallet?.balances.find((b) => b.currency === this.tCurrency)?.amountMinor ?? 0;
  }

  ngOnInit(): void {
    this.api.listWallets().subscribe({
      next: (ws) => {
        // Transfers can only move between wallets owned by the signed-in user.
        // Shared wallets remain visible on the overview/detail screens but must not
        // appear here because the API correctly rejects them as transfer targets.
        const owned = ws.filter((w) => !w.isShared);
        this.wallets.set(owned);
        this.tFrom = owned[0]?.id ?? null;
        this.tTo = owned[1]?.id ?? null;
      },
      error: () => {},
    });
  }

  back(): void {
    this.router.navigateByUrl('/wallets');
  }

  async transfer(): Promise<void> {
    if (this.tFrom == null || this.tTo == null) return;
    if (Number(this.tFrom) === Number(this.tTo)) { this.err.set('សូមជ្រើសកាបូបពីរផ្សេងគ្នា'); return; }
    if (this.tAmount <= 0) { this.err.set('សូមបញ្ចូលចំនួន'); return; }
    const amountMinor = toMinor(this.tAmount, this.tCurrency);
    if (amountMinor > this.sourceBalance()) { this.err.set('សមតុល្យក្នុងកាបូបមិនគ្រប់គ្រាន់'); return; }
    const from = this.wallets().find((w) => w.id === Number(this.tFrom))?.name ?? '';
    const to = this.wallets().find((w) => w.id === Number(this.tTo))?.name ?? '';
    if (!(await this.tg.confirm(`ផ្ទេរ ${formatMinor(amountMinor, this.tCurrency)} ពី ${from} ទៅ ${to}?`))) return;
    this.busy.set(true);
    this.err.set(null);
    this.api.createTransfer({
      fromWalletId: Number(this.tFrom),
      toWalletId: Number(this.tTo),
      amountMinor,
      currency: this.tCurrency,
    }).subscribe({
      next: () => { this.busy.set(false); this.tg.haptic(); this.back(); },
      error: (e) => { this.busy.set(false); this.err.set(e?.error?.error || 'ផ្ទេរមិនបាន'); },
    });
  }
}
