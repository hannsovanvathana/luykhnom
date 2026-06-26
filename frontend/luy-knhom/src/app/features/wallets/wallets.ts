import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';
import { ApiService } from '../../core/api.service';
import { TelegramService } from '../../core/telegram.service';
import { Currency, Money, WalletDto } from '../../core/models';
import { formatMinor, toMinor } from '../../core/money';

const WALLET_ICONS: Record<string, string> = {
  cash:   `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" width="22" height="22"><rect x="2" y="6" width="20" height="12" rx="2"/><circle cx="12" cy="12" r="2.5"/><path d="M6 12h.01M18 12h.01"/></svg>`,
  bank:   `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" width="22" height="22"><path d="M3 10l9-6 9 6"/><path d="M5 10v9M19 10v9M9 10v9M15 10v9"/><path d="M3 21h18"/></svg>`,
  card:   `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" width="22" height="22"><rect x="2" y="5" width="20" height="14" rx="2"/><path d="M2 10h20"/></svg>`,
  wallet: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" width="22" height="22"><path d="M21 12V7H5a2 2 0 010-4h14v4"/><path d="M3 5v14a2 2 0 002 2h16v-5"/><path d="M18 12a2 2 0 000 4h4v-4z"/></svg>`,
};

@Component({
  selector: 'app-wallets',
  imports: [FormsModule],
  template: `
    <div class="app-bar">
      <span class="app-bar__title">កាបូប</span>
      <button class="icon-btn" (click)="openNew()" aria-label="new">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" width="20" height="20"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
      </button>
    </div>

    @if (loading()) {
      <p class="muted">កំពុងផ្ទុក…</p>
    } @else if (wallets().length === 0) {
      <div class="empty">
        <span [innerHTML]="icon('wallet')"></span>
        <p>មិនទាន់មានកាបូបទេ</p>
        <button class="btn btn--primary empty__cta" (click)="openNew()">បង្កើតកាបូប</button>
      </div>
    } @else {
      <div class="list">
        @for (w of wallets(); track w.id) {
          <div class="wcard">
            <div class="wcard__ic" [innerHTML]="icon(w.icon)"></div>
            <div class="wcard__main">
              <div class="wcard__name">{{ w.name }}</div>
              <div class="wcard__bals">
                @for (b of w.balances; track b.currency) {
                  <span class="money" [class.money--expense]="b.amountMinor < 0">{{ fmt(b) }}</span>
                }
              </div>
            </div>
            <button class="wcard__del" (click)="remove(w)" aria-label="delete">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" width="17" height="17"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 01-2 2H8a2 2 0 01-2-2L5 6m3 0V4a2 2 0 012-2h4a2 2 0 012 2v2"/></svg>
            </button>
          </div>
        }
      </div>

      @if (wallets().length >= 2) {
        <button class="btn btn--ghost transfer-btn" (click)="openTransfer()">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" width="18" height="18"><path d="M17 1l4 4-4 4"/><path d="M3 11V9a4 4 0 014-4h14"/><path d="M7 23l-4-4 4-4"/><path d="M21 13v2a4 4 0 01-4 4H3"/></svg>
          ផ្ទេរប្រាក់រវាងកាបូប
        </button>
      }
    }

    @if (showNew()) {
      <div class="modal-backdrop" (click)="showNew.set(false)"></div>
      <div class="modal">
        <h3 class="modal-title">កាបូបថ្មី</h3>
        <div class="form-group">
          <label>ឈ្មោះ</label>
          <input class="field" [(ngModel)]="fName" placeholder="ឧ. សាច់ប្រាក់ / ABA / Wing" />
        </div>
        <div class="form-group">
          <label>រូបតំណាង</label>
          <div class="icon-picker">
            @for (k of iconKeys; track k) {
              <button class="icon-opt" [class.icon-opt--on]="fIcon === k" (click)="fIcon = k" [innerHTML]="icon(k)"></button>
            }
          </div>
        </div>
        @if (err()) { <p class="err">{{ err() }}</p> }
        <div class="modal-actions">
          <button class="btn btn--ghost" (click)="showNew.set(false)">បិទ</button>
          <button class="btn btn--primary" (click)="save()" [disabled]="busy()">រក្សាទុក</button>
        </div>
      </div>
    }

    @if (showTransfer()) {
      <div class="modal-backdrop" (click)="showTransfer.set(false)"></div>
      <div class="modal">
        <h3 class="modal-title">ផ្ទេរប្រាក់</h3>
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
        </div>
        @if (err()) { <p class="err">{{ err() }}</p> }
        <div class="modal-actions">
          <button class="btn btn--ghost" (click)="showTransfer.set(false)">បិទ</button>
          <button class="btn btn--primary" (click)="transfer()" [disabled]="busy()">ផ្ទេរ</button>
        </div>
      </div>
    }
  `,
  styles: [`
    :host { display:block; padding:var(--space-4); }
    .muted { color:var(--text-muted); font-size:14px; padding:var(--space-4) 0; text-align:center; }
    .empty__cta { width:auto; padding:11px 18px; margin-top:var(--space-2); }
    .empty span { display:flex; justify-content:center; color:var(--text-muted); margin-bottom:var(--space-2); }

    .list { display:flex; flex-direction:column; gap:var(--space-2); }
    .wcard { display:flex; align-items:center; gap:var(--space-3); background:var(--surface); border:0.5px solid var(--hairline); border-radius:var(--radius-lg); padding:var(--space-3) var(--space-4); }
    .wcard__ic { width:40px; height:40px; border-radius:12px; display:flex; align-items:center; justify-content:center; background:var(--accent-soft); color:var(--accent); flex-shrink:0; }
    .wcard__main { flex:1; min-width:0; }
    .wcard__name { font-size:14.5px; font-weight:600; }
    .wcard__bals { display:flex; flex-wrap:wrap; gap:var(--space-3); margin-top:2px; }
    .wcard__bals .money { font-size:13px; font-weight:600; }
    .wcard__del { background:none; border:none; color:var(--text-muted); cursor:pointer; padding:6px; display:flex; }
    .wcard__del:active { color:var(--danger); }

    .transfer-btn { display:flex; align-items:center; justify-content:center; gap:8px; margin-top:var(--space-4); }

    .modal-backdrop { position:fixed; inset:0; background:rgba(0,0,0,0.5); z-index:1000; }
    .modal { position:fixed; bottom:0; left:50%; transform:translateX(-50%); width:100%; max-width:500px; background:var(--surface); border-radius:var(--radius-xl) var(--radius-xl) 0 0; padding:var(--space-5); padding-bottom:calc(var(--space-5) + var(--safe-bottom)); z-index:1001; box-shadow:0 -4px 20px rgba(0,0,0,0.12); }
    .modal-title { font-size:18px; font-weight:600; margin-bottom:var(--space-4); text-align:center; }
    .form-group { margin-bottom:var(--space-3); }
    .form-group label { display:block; font-size:12.5px; color:var(--text-muted); margin-bottom:var(--space-2); }
    .input-with-cur { display:flex; gap:var(--space-2); }
    .cur-select { width:84px; flex-shrink:0; }
    .icon-picker { display:flex; gap:var(--space-2); }
    .icon-opt { width:48px; height:48px; border-radius:12px; border:1px solid var(--hairline); background:var(--surface); color:var(--text-muted); display:flex; align-items:center; justify-content:center; cursor:pointer; }
    .icon-opt--on { border-color:var(--accent); color:var(--accent); background:var(--accent-soft); }
    .err { color:var(--danger); font-size:13px; margin:0 0 var(--space-2); }
    .modal-actions { display:flex; gap:var(--space-3); margin-top:var(--space-4); }
    .modal-actions .btn { flex:1; }
  `],
})
export class WalletsComponent implements OnInit {
  private api = inject(ApiService);
  private tg = inject(TelegramService);
  private sanitizer = inject(DomSanitizer);

  protected wallets = signal<WalletDto[]>([]);
  protected loading = signal(true);
  protected busy = signal(false);
  protected err = signal<string | null>(null);

  protected showNew = signal(false);
  protected showTransfer = signal(false);

  protected readonly iconKeys = Object.keys(WALLET_ICONS);
  protected fName = '';
  protected fIcon = 'cash';

  protected tFrom: number | null = null;
  protected tTo: number | null = null;
  protected tAmount = 0;
  protected tCurrency: Currency = 'KHR';

  ngOnInit(): void { this.load(); }

  private load(): void {
    this.loading.set(true);
    this.api.listWallets().subscribe({
      next: (w) => { this.wallets.set(w); this.loading.set(false); },
      error: () => this.loading.set(false),
    });
  }

  protected fmt = (m: Money) => formatMinor(m.amountMinor, m.currency);
  icon(key: string): SafeHtml {
    return this.sanitizer.bypassSecurityTrustHtml(WALLET_ICONS[key] ?? WALLET_ICONS['wallet']);
  }

  openNew(): void { this.fName = ''; this.fIcon = 'cash'; this.err.set(null); this.showNew.set(true); }

  save(): void {
    if (!this.fName.trim()) { this.err.set('សូមបញ្ចូលឈ្មោះ'); return; }
    this.busy.set(true);
    this.api.createWallet({ name: this.fName.trim(), icon: this.fIcon }).subscribe({
      next: () => { this.busy.set(false); this.showNew.set(false); this.tg.haptic(); this.load(); },
      error: (e) => { this.busy.set(false); this.err.set(e?.error?.error || 'រក្សាទុកមិនបាន'); },
    });
  }

  openTransfer(): void {
    const ws = this.wallets();
    this.tFrom = ws[0]?.id ?? null;
    this.tTo = ws[1]?.id ?? null;
    this.tAmount = 0;
    this.tCurrency = 'KHR';
    this.err.set(null);
    this.showTransfer.set(true);
  }

  transfer(): void {
    if (this.tFrom == null || this.tTo == null) return;
    if (Number(this.tFrom) === Number(this.tTo)) { this.err.set('សូមជ្រើសកាបូបពីរផ្សេងគ្នា'); return; }
    if (this.tAmount <= 0) { this.err.set('សូមបញ្ចូលចំនួន'); return; }
    this.busy.set(true);
    this.api.createTransfer({
      fromWalletId: Number(this.tFrom),
      toWalletId: Number(this.tTo),
      amountMinor: toMinor(this.tAmount, this.tCurrency),
      currency: this.tCurrency,
    }).subscribe({
      next: () => { this.busy.set(false); this.showTransfer.set(false); this.tg.haptic(); this.load(); },
      error: (e) => { this.busy.set(false); this.err.set(e?.error?.error || 'ផ្ទេរមិនបាន'); },
    });
  }

  async remove(w: WalletDto): Promise<void> {
    if (!(await this.tg.confirm(`លុបកាបូប "${w.name}"? ប្រតិបត្តិការនឹងលែងភ្ជាប់នឹងកាបូបនេះ។`))) return;
    this.api.deleteWallet(w.id).subscribe(() => this.load());
  }
}
