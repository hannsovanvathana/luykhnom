import { Component, OnInit, computed, inject, signal, ChangeDetectionStrategy } from '@angular/core';
import { Router } from '@angular/router';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';
import { ApiService } from '../../core/api.service';
import { TelegramService } from '../../core/telegram.service';
import { AuthService } from '../../core/auth.service';
import { PrefsService } from '../../core/prefs.service';
import { Currency, Money, WalletDto } from '../../core/models';
import { formatMinor } from '../../core/money';

const WALLET_ICONS: Record<string, string> = {
  cash:   `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" width="22" height="22"><rect x="2" y="6" width="20" height="12" rx="2"/><circle cx="12" cy="12" r="2.5"/><path d="M6 12h.01M18 12h.01"/></svg>`,
  bank:   `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" width="22" height="22"><path d="M3 10l9-6 9 6"/><path d="M5 10v9M19 10v9M9 10v9M15 10v9"/><path d="M3 21h18"/></svg>`,
  card:   `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" width="22" height="22"><rect x="2" y="5" width="20" height="14" rx="2"/><path d="M2 10h20"/></svg>`,
  wallet: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" width="22" height="22"><path d="M21 12V7H5a2 2 0 010-4h14v4"/><path d="M3 5v14a2 2 0 002 2h16v-5"/><path d="M18 12a2 2 0 000 4h4v-4z"/></svg>`,
  coins:  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" width="22" height="22"><circle cx="8" cy="8" r="6"/><path d="M18.09 10.37A6 6 0 1 1 10.34 18"/><path d="M7 6h1v4"/><path d="m16.71 13.88.7.71-2.82 2.82"/></svg>`,
  mobile: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" width="22" height="22"><rect x="5" y="2" width="14" height="20" rx="2.5"/><path d="M11 18h2"/></svg>`,
  qr:     `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" width="22" height="22"><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><path d="M14 14h3v3"/><path d="M21 14v7h-7"/></svg>`,
  safe:   `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" width="22" height="22"><rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="13" cy="12" r="3.5"/><path d="M13 9.5v.01M13 14.5v.01M10.5 12h.01M15.5 12h.01"/><path d="M6 20v1M18 20v1"/></svg>`,
  gift:   `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" width="22" height="22"><rect x="3" y="8" width="18" height="4" rx="1"/><path d="M12 8v13"/><path d="M19 12v7a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-7"/><path d="M12 8S10.5 3 8 3a2.5 2.5 0 0 0 0 5"/><path d="M12 8s1.5-5 4-5a2.5 2.5 0 0 1 0 5"/></svg>`,
};

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'app-wallets',
  template: `
    <div class="app-bar">
      <button class="icon-btn" (click)="back()" aria-label="back">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" width="20" height="20"><polyline points="15 18 9 12 15 6"/></svg>
      </button>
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
      <div class="networth">
        <div class="networth__top">
          <span class="networth__label">ទ្រព្យសរុប (Net worth)</span>
          <div class="nw-toggle">
            <button class="nw-tg" [class.nw-tg--on]="currency() === 'KHR'" (click)="prefs.setCurrency('KHR')">៛</button>
            <button class="nw-tg" [class.nw-tg--on]="currency() === 'USD'" (click)="prefs.setCurrency('USD')">$</button>
          </div>
        </div>
        <div class="money networth__v" [class.money--expense]="netWorthCombined() < 0">{{ fmtM(netWorthCombined(), currency()) }}</div>
        <div class="networth__alt">≈ {{ fmtM(netWorthAlt(), currency() === 'KHR' ? 'USD' : 'KHR') }} · 1$ = {{ rateText() }}៛</div>
      </div>
      <div class="list">
        @for (w of wallets(); track w.id) {
          <div class="wcard">
            <button class="wcard__open" (click)="openDetail(w)" aria-label="open wallet">
              <span class="wcard__ic" [innerHTML]="icon(w.icon)"></span>
              <span class="wcard__main">
                <span class="wcard__name">{{ w.name }}</span>
                <span class="money wcard__bal" [class.money--expense]="walletTotal(w) < 0">{{ fmtM(walletTotal(w), currency()) }}</span>
              </span>
              <svg class="wcard__chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" width="16" height="16"><polyline points="9 18 15 12 9 6"/></svg>
            </button>
            <div class="wcard__acts">
              <button class="wcard__act" (click)="openEdit(w)" aria-label="edit">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" width="17" height="17"><path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>
              </button>
              <button class="wcard__act wcard__act--share" (click)="openShare(w)" aria-label="share">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" width="17" height="17"><path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8"/><polyline points="16 6 12 2 8 6"/><line x1="12" y1="2" x2="12" y2="15"/></svg>
              </button>
              <button class="wcard__act wcard__act--del" (click)="remove(w)" aria-label="delete">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" width="17" height="17"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 01-2 2H8a2 2 0 01-2-2L5 6m3 0V4a2 2 0 012-2h4a2 2 0 012 2v2"/></svg>
              </button>
            </div>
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

  `,
  styles: [`
    :host { display:block; padding:var(--space-4); max-width:600px; margin:0 auto; width:100%; }
    .muted { color:var(--text-muted); font-size:14px; padding:var(--space-4) 0; text-align:center; }
    .empty__cta { width:auto; padding:11px 18px; margin-top:var(--space-2); }
    .empty span { display:flex; justify-content:center; color:var(--text-muted); margin-bottom:var(--space-2); }

    .list { display:flex; flex-direction:column; gap:var(--space-2); }
    .wcard { display:flex; align-items:center; background:var(--surface); border:0.5px solid var(--hairline); border-radius:var(--radius-lg); padding-right:var(--space-2); overflow:hidden; }
    /* The whole left area is one big tappable target → opens the wallet detail. */
    .wcard__open { flex:1; min-width:0; display:flex; align-items:center; gap:var(--space-3); background:none; border:none; cursor:pointer; font-family:var(--font-app); text-align:left; padding:var(--space-3) var(--space-4); color:var(--text); }
    .wcard__open:active { background:var(--surface-2); }
    .wcard__ic { width:44px; height:44px; border-radius:13px; display:inline-flex; align-items:center; justify-content:center; background:var(--accent-soft); color:var(--accent); flex-shrink:0; }
    .wcard__main { flex:1; min-width:0; display:flex; flex-direction:column; gap:2px; }
    .wcard__name { font-size:15px; font-weight:600; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
    .wcard__bal { font-size:16px; font-weight:700; text-align:left; font-variant-numeric:tabular-nums; }
    .wcard__chev { color:var(--text-tertiary); flex-shrink:0; }
    /* Action buttons: 38px tap targets, clearly separated by a hairline. */
    .wcard__acts { display:flex; align-items:center; gap:2px; padding-left:var(--space-2); border-left:0.5px solid var(--hairline); flex-shrink:0; }
    .wcard__act { width:38px; height:38px; border-radius:10px; display:flex; align-items:center; justify-content:center; background:none; border:none; color:var(--text-muted); cursor:pointer; transition:background .15s ease, color .15s ease; }
    .wcard__act:active { background:var(--surface-2); transform:scale(0.92); }
    .wcard__act--share { color:var(--accent); }
    .wcard__act--del:active { color:var(--danger); }

    .transfer-btn { display:flex; align-items:center; justify-content:center; gap:8px; margin-top:var(--space-4); }

    .networth { background:var(--surface); border:0.5px solid var(--hairline); border-radius:var(--radius-lg); padding:var(--space-4); margin-bottom:var(--space-3); }
    .networth__top { display:flex; align-items:center; justify-content:space-between; gap:var(--space-2); margin-bottom:4px; }
    .networth__label { font-size:12px; color:var(--text-muted); }
    .networth__v { font-size:clamp(22px, 7vw, 28px); font-weight:700; font-variant-numeric:tabular-nums; text-align:left; overflow-wrap:anywhere; }
    .networth__alt { font-size:12.5px; color:var(--text-muted); font-variant-numeric:tabular-nums; margin-top:3px; }
    .nw-toggle { display:flex; background:var(--bg); border:0.5px solid var(--hairline); border-radius:999px; padding:2px; gap:2px; }
    .nw-tg { min-width:28px; padding:3px 9px; border:none; background:transparent; color:var(--text-muted); border-radius:999px; font-size:13px; font-weight:600; cursor:pointer; font-family:var(--font-app); }
    .nw-tg--on { background:var(--surface); color:var(--accent); box-shadow:var(--shadow-sm); }
    .wcard__main { cursor:pointer; }
    .wcard__ic { cursor:pointer; }
  `],
})
export class WalletsComponent implements OnInit {
  private api = inject(ApiService);
  private tg = inject(TelegramService);
  private sanitizer = inject(DomSanitizer);
  private auth = inject(AuthService);
  private router = inject(Router);
  protected prefs = inject(PrefsService);

  protected wallets = signal<WalletDto[]>([]);
  protected loading = signal(true);

  // Total balance across all wallets, summed per currency.
  protected netWorth = computed<Money[]>(() => {
    const totals = new Map<string, number>();
    for (const w of this.wallets())
      for (const b of w.balances)
        totals.set(b.currency, (totals.get(b.currency) ?? 0) + b.amountMinor);
    return [...totals.entries()]
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([currency, amountMinor]) => ({ amountMinor, currency } as Money));
  });

  // Display currency (shared with Home) + USD→KHR rate, so every balance shows
  // as ONE combined number instead of a confusing "497,200៛  $-20.95" pair.
  protected currency = this.prefs.currency;
  private rate = computed(() => this.auth.user()?.usdToKhrRate || 4100);
  protected rateText = computed(() => Math.round(this.rate()).toLocaleString('en-US'));

  /** Combine a set of per-currency balances into one currency's minor units. */
  private combine(balances: Money[], cur: Currency): number {
    const r = this.rate();
    let total = 0;
    for (const b of balances) {
      if (b.currency === cur) total += b.amountMinor;
      else if (cur === 'KHR' && b.currency === 'USD') total += Math.round((b.amountMinor * r) / 100);
      else if (cur === 'USD' && b.currency === 'KHR') total += Math.round((b.amountMinor / r) * 100);
    }
    return Math.round(total);
  }
  protected netWorthCombined = computed(() => this.combine(this.netWorth(), this.currency()));
  protected netWorthAlt = computed(() => this.combine(this.netWorth(), this.currency() === 'KHR' ? 'USD' : 'KHR'));
  protected walletTotal(w: WalletDto): number { return this.combine(w.balances, this.currency()); }
  protected fmtM = (minor: number, cur: Currency) => formatMinor(minor, cur);

  ngOnInit(): void { this.load(); }

  private load(): void {
    this.loading.set(true);
    this.api.listWallets().subscribe({
      next: (w) => { this.wallets.set(w); this.loading.set(false); },
      error: () => this.loading.set(false),
    });
  }

  icon(key: string): SafeHtml {
    return this.sanitizer.bypassSecurityTrustHtml(WALLET_ICONS[key] ?? WALLET_ICONS['wallet']);
  }

  back(): void {
    this.router.navigateByUrl('/home');
  }

  openNew(): void {
    this.router.navigateByUrl('/wallets/new');
  }

  openEdit(w: WalletDto): void {
    this.router.navigate(['/wallets', w.id, 'edit']);
  }

  openTransfer(): void {
    this.router.navigateByUrl('/wallets/transfer');
  }

  openDetail(w: WalletDto): void {
    this.router.navigate(['/wallets', w.id]);
  }

  openShare(w: WalletDto): void {
    this.router.navigate(['/wallets', w.id, 'share']);
  }

  async remove(w: WalletDto): Promise<void> {
    if (!(await this.tg.confirm(`លុបកាបូប "${w.name}"? ប្រតិបត្តិការនឹងលែងភ្ជាប់នឹងកាបូបនេះ។`))) return;
    this.api.deleteWallet(w.id).subscribe({
      next: () => this.load(),
      error: () => { this.tg.alert('លុបមិនបាន'); },
    });
  }
}
