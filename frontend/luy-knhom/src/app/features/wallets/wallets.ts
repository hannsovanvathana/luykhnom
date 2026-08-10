import { Component, OnInit, computed, inject, signal, ChangeDetectionStrategy } from '@angular/core';
import { Router } from '@angular/router';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';
import { ApiService } from '../../core/api.service';
import { PrefsService } from '../../core/prefs.service';
import { TelegramService } from '../../core/telegram.service';
import { Currency, WalletDto, WalletOverviewDto } from '../../core/models';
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
      <button class="icon-btn" type="button" (click)="back()" aria-label="ត្រឡប់ទៅទំព័រដើម">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" width="20" height="20"><polyline points="15 18 9 12 15 6"/></svg>
      </button>
      <span class="app-bar__title">កាបូបលុយ</span>
      <button class="new-btn" type="button" (click)="openNew()">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" width="17" height="17"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
        <span>កាបូបថ្មី</span>
      </button>
    </div>

    @if (loading()) {
      <div class="wallet-skeleton card" aria-label="កំពុងផ្ទុក">
        <div class="skeleton wallet-skeleton__label"></div>
        <div class="skeleton wallet-skeleton__amount"></div>
        <div class="skeleton wallet-skeleton__row"></div>
      </div>
    } @else if (error()) {
      <div class="error-state" role="alert">
        <span class="error-state__icon">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" width="28" height="28"><circle cx="12" cy="12" r="9"/><path d="M12 8v5"/><path d="M12 17h.01"/></svg>
        </span>
        <strong>មិនអាចបង្ហាញកាបូបបាន</strong>
        <span>សូមពិនិត្យអ៊ីនធឺណិត ហើយព្យាយាមម្ដងទៀត។</span>
        <button class="btn btn--primary" type="button" (click)="load()">ព្យាយាមម្ដងទៀត</button>
      </div>
    } @else {
      <section class="wallet-hero card" aria-label="សាច់ប្រាក់សរុប">
        <div class="wallet-hero__top">
          <div>
            <div class="wallet-hero__eyebrow">សាច់ប្រាក់សរុប</div>
            <div class="wallet-hero__hint">រួមទាំងប្រតិបត្តិការក្រៅកាបូប</div>
          </div>
          <div class="currency-tabs" role="group" aria-label="ជ្រើសរើសរូបិយប័ណ្ណ">
            @for (cur of currencies; track cur) {
              <button type="button" [class.currency-tabs__button--active]="selectedCurrency() === cur" (click)="selectCurrency(cur)">
                {{ cur === 'KHR' ? '៛ KHR' : '$ USD' }}
              </button>
            }
          </div>
        </div>
        <div class="money wallet-hero__amount" [class.money--expense]="cashFor(selectedCurrency()) < 0">
          {{ fmtM(cashFor(selectedCurrency()), selectedCurrency()) }}
        </div>
      </section>

      @if (unassignedFor(selectedCurrency()) !== 0) {
        <button class="unassigned" type="button" (click)="goHistory()">
          <span class="unassigned__icon">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" width="21" height="21"><path d="M4 7h16v12H4z"/><path d="M7 7V5h5l2 2"/><path d="M12 11v3"/><path d="M12 17h.01"/></svg>
          </span>
          <span class="unassigned__main">
            <strong>លុយមិនទាន់ដាក់កាបូប</strong>
            <small>បើកប្រវត្តិដើម្បីកែ និងជ្រើសកាបូប</small>
          </span>
          <span class="money unassigned__amount" [class.money--expense]="unassignedFor(selectedCurrency()) < 0">
            {{ fmtM(unassignedFor(selectedCurrency()), selectedCurrency()) }}
          </span>
          <svg class="unassigned__chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" width="15" height="15"><polyline points="9 18 15 12 9 6"/></svg>
        </button>
      }

      <div class="section-head">
        <h2>កាបូបរបស់អ្នក</h2>
        <span>{{ wallets().length }} កាបូប</span>
      </div>

      @if (wallets().length === 0) {
        <div class="empty">
          <span [innerHTML]="icon('wallet')"></span>
          <strong>ចាប់ផ្ដើមជាមួយកាបូបមួយ</strong>
          <p>បង្កើតកាបូបសាច់ប្រាក់ ឬគណនីធនាគារ ដើម្បីឃើញថាលុយនៅទីណា។</p>
          <button class="btn btn--primary empty__cta" type="button" (click)="openNew()">បង្កើតកាបូប</button>
        </div>
      } @else {
        <div class="list">
          @for (w of wallets(); track w.id) {
            <article class="wcard">
              <div class="wcard__row">
                <button class="wcard__open" type="button" (click)="openDetail(w)">
                  <span class="wcard__ic" [innerHTML]="icon(w.icon)"></span>
                  <span class="wcard__main">
                    <span class="wcard__name">{{ w.name }}</span>
                    <span class="wcard__meta">{{ w.isShared ? 'បានចែករំលែកជាមួយអ្នក' : (selectedCurrency() === 'KHR' ? 'រៀល' : 'ដុល្លារ') }}</span>
                  </span>
                  <span class="money wcard__bal" [class.money--expense]="balanceFor(w, selectedCurrency()) < 0">
                    {{ fmtM(balanceFor(w, selectedCurrency()), selectedCurrency()) }}
                  </span>
                  <svg class="wcard__chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" width="16" height="16"><polyline points="9 18 15 12 9 6"/></svg>
                </button>
                @if (!w.isShared) {
                  <button class="wcard__more" type="button" (click)="toggleMenu(w.id)" [attr.aria-expanded]="menuWalletId() === w.id" [attr.aria-label]="'គ្រប់គ្រង ' + w.name">
                    <svg viewBox="0 0 24 24" fill="currentColor" width="18" height="18"><circle cx="5" cy="12" r="1.5"/><circle cx="12" cy="12" r="1.5"/><circle cx="19" cy="12" r="1.5"/></svg>
                  </button>
                }
              </div>
              @if (menuWalletId() === w.id) {
                <div class="wcard__menu">
                  <button type="button" (click)="openEdit(w)">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" width="17" height="17"><path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>
                    កែព័ត៌មាន
                  </button>
                  <button type="button" (click)="openShare(w)">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" width="17" height="17"><path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8"/><polyline points="16 6 12 2 8 6"/><line x1="12" y1="2" x2="12" y2="15"/></svg>
                    ចែករំលែក
                  </button>
                  <button class="wcard__delete" type="button" (click)="remove(w)">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" width="17" height="17"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 01-2 2H8a2 2 0 01-2-2L5 6m3 0V4a2 2 0 012-2h4a2 2 0 012 2v2"/></svg>
                    លុប
                  </button>
                </div>
              }
            </article>
          }
        </div>
      }

      @if (ownedWallets().length >= 2) {
        <button class="transfer-btn" type="button" (click)="openTransfer()">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" width="18" height="18"><path d="M17 3l4 4-4 4"/><path d="M3 13V9a2 2 0 0 1 2-2h16"/><path d="M7 21l-4-4 4-4"/><path d="M21 11v4a2 2 0 0 1-2 2H3"/></svg>
          ផ្ទេររវាងកាបូប
        </button>
      }
    }

  `,
  styles: [`
    :host { display:block; padding:var(--space-4); max-width:600px; margin:0 auto; width:100%; }
    .app-bar { margin-bottom:var(--space-5); }
    .new-btn { min-height:40px; display:flex; align-items:center; gap:6px; padding:0 13px; border:none; border-radius:999px; background:var(--accent); color:var(--accent-text); font-size:13px; font-weight:600; cursor:pointer; }
    .wallet-hero { padding:var(--space-5); margin-bottom:var(--space-3); }
    .wallet-hero__top { display:flex; align-items:flex-start; justify-content:space-between; gap:var(--space-3); }
    .wallet-hero__eyebrow { font-size:13px; font-weight:600; }
    .wallet-hero__hint { margin-top:2px; color:var(--text-muted); font-size:11.5px; line-height:1.5; }
    .wallet-hero__amount { margin-top:var(--space-5); font-size:clamp(30px,9vw,40px); font-weight:600; line-height:1.15; text-align:left; overflow-wrap:anywhere; white-space:normal; }
    .currency-tabs { display:flex; padding:3px; border-radius:999px; background:var(--surface-2); flex-shrink:0; }
    .currency-tabs button { min-height:34px; padding:0 10px; border:0; border-radius:999px; background:transparent; color:var(--text-muted); font:500 11px var(--font-app); cursor:pointer; }
    .currency-tabs .currency-tabs__button--active { background:var(--surface); color:var(--text); box-shadow:0 1px 3px rgba(0,0,0,.08); }
    .unassigned { width:100%; display:flex; align-items:center; gap:var(--space-3); padding:13px var(--space-4); margin-bottom:var(--space-5); border:0.5px solid rgba(255,149,0,.28); border-radius:var(--radius-lg); background:var(--warning-soft); color:var(--text); text-align:left; font-family:var(--font-app); cursor:pointer; }
    .unassigned__icon { width:40px; height:40px; display:flex; align-items:center; justify-content:center; border-radius:12px; background:var(--surface); color:var(--warning); flex-shrink:0; }
    .unassigned__main { flex:1; min-width:0; display:flex; flex-direction:column; }
    .unassigned__main strong { font-size:13px; font-weight:600; }
    .unassigned__main small { color:var(--text-muted); font-size:11px; line-height:1.5; }
    .unassigned__amount { font-size:13px; font-weight:600; }
    .unassigned__chev { color:var(--text-muted); flex-shrink:0; }
    .section-head { display:flex; align-items:baseline; justify-content:space-between; margin:0 2px var(--space-2); }
    .section-head h2 { font-size:15px; }
    .section-head span { color:var(--text-muted); font-size:12px; }
    .list { display:flex; flex-direction:column; gap:var(--space-2); }
    .wcard { background:var(--surface); border:0.5px solid var(--hairline); border-radius:var(--radius-lg); overflow:hidden; }
    .wcard__row { display:flex; align-items:stretch; }
    .wcard__open { flex:1; min-width:0; display:flex; align-items:center; gap:var(--space-3); padding:14px 8px 14px var(--space-4); border:0; background:transparent; color:var(--text); text-align:left; font-family:var(--font-app); cursor:pointer; }
    .wcard__open:active, .wcard__more:active { background:var(--surface-2); }
    .wcard__ic { width:44px; height:44px; display:flex; align-items:center; justify-content:center; border-radius:14px; background:var(--accent-soft); color:var(--accent); flex-shrink:0; }
    .wcard__main { flex:1; min-width:0; display:flex; flex-direction:column; }
    .wcard__name { overflow:hidden; text-overflow:ellipsis; white-space:nowrap; font-size:14px; font-weight:600; }
    .wcard__meta { overflow:hidden; text-overflow:ellipsis; white-space:nowrap; color:var(--text-muted); font-size:11.5px; line-height:1.5; }
    .wcard__bal { max-width:38%; overflow:hidden; text-overflow:ellipsis; font-size:14px; font-weight:600; }
    .wcard__chev { color:var(--text-tertiary); flex-shrink:0; }
    .wcard__more { width:44px; border:0; border-left:0.5px solid var(--hairline); background:transparent; color:var(--text-muted); display:flex; align-items:center; justify-content:center; cursor:pointer; }
    .wcard__menu { display:grid; grid-template-columns:repeat(3,1fr); border-top:0.5px solid var(--hairline); background:var(--surface-2); }
    .wcard__menu button { min-height:46px; display:flex; align-items:center; justify-content:center; gap:6px; border:0; border-right:0.5px solid var(--hairline); background:transparent; color:var(--text-muted); font:500 11.5px var(--font-app); cursor:pointer; }
    .wcard__menu button:last-child { border-right:0; }
    .wcard__menu .wcard__delete { color:var(--danger); }
    .transfer-btn { width:100%; min-height:48px; display:flex; align-items:center; justify-content:center; gap:8px; margin-top:var(--space-4); border:0.5px solid var(--hairline); border-radius:var(--radius-md); background:var(--surface); color:var(--accent); font:600 13px var(--font-app); cursor:pointer; }
    .empty { margin-top:0; }
    .empty strong { color:var(--text); font-size:15px; }
    .empty p { margin:0; max-width:320px; }
    .empty span { display:flex; justify-content:center; color:var(--text-muted); }
    .empty__cta { width:auto; padding:11px 18px; margin-top:var(--space-2); }
    .error-state { min-height:260px; display:flex; flex-direction:column; align-items:center; justify-content:center; gap:var(--space-2); padding:var(--space-6); border:0.5px solid var(--hairline); border-radius:var(--radius-lg); background:var(--surface); color:var(--text-muted); text-align:center; font-size:13px; }
    .error-state strong { color:var(--text); font-size:15px; }
    .error-state__icon { color:var(--danger); }
    .error-state .btn { width:auto; margin-top:var(--space-2); }
    .wallet-skeleton { padding:var(--space-5); }
    .wallet-skeleton__label { width:35%; height:14px; }
    .wallet-skeleton__amount { width:60%; height:38px; margin-top:var(--space-5); }
    .wallet-skeleton__row { height:72px; margin-top:var(--space-6); }
    @media (max-width:380px) {
      .new-btn span { display:none; }
      .new-btn { width:40px; padding:0; justify-content:center; }
      .wallet-hero__top { flex-direction:column; }
      .currency-tabs { align-self:flex-start; }
    }
  `],
})
export class WalletsComponent implements OnInit {
  private api = inject(ApiService);
  private tg = inject(TelegramService);
  private sanitizer = inject(DomSanitizer);
  private router = inject(Router);
  private prefs = inject(PrefsService);

  protected wallets = signal<WalletDto[]>([]);
  protected loading = signal(true);
  protected error = signal(false);
  protected overview = signal<WalletOverviewDto | null>(null);
  protected selectedCurrency = signal<Currency>(this.prefs.currency());
  protected menuWalletId = signal<number | null>(null);
  protected ownedWallets = computed(() => this.wallets().filter((w) => !w.isShared));

  protected readonly currencies: Currency[] = ['KHR', 'USD'];
  protected cashFor(cur: Currency): number { return this.overview()?.cashBalances.find((b) => b.currency === cur)?.amountMinor ?? 0; }
  protected unassignedFor(cur: Currency): number { return this.overview()?.unassignedBalances.find((b) => b.currency === cur)?.amountMinor ?? 0; }
  protected balanceFor(w: WalletDto, cur: Currency): number {
    return w.balances.find((b) => b.currency === cur)?.amountMinor ?? 0;
  }
  protected fmtM = (minor: number, cur: Currency) => formatMinor(minor, cur);

  ngOnInit(): void { this.load(); }

  protected load(): void {
    this.loading.set(true);
    this.error.set(false);
    this.api.walletOverview().subscribe({
      next: (overview) => {
        this.overview.set(overview);
        this.wallets.set(overview.wallets);
        this.loading.set(false);
      },
      error: () => { this.error.set(true); this.loading.set(false); },
    });
  }

  selectCurrency(currency: Currency): void {
    this.selectedCurrency.set(currency);
    this.prefs.setCurrency(currency);
    this.menuWalletId.set(null);
    this.tg.haptic();
  }

  toggleMenu(walletId: number): void {
    this.menuWalletId.update((open) => open === walletId ? null : walletId);
    this.tg.haptic();
  }

  goHistory(): void { this.router.navigateByUrl('/history'); }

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
    this.menuWalletId.set(null);
    this.router.navigate(['/wallets', w.id, 'edit']);
  }

  openTransfer(): void {
    this.router.navigateByUrl('/wallets/transfer');
  }

  openDetail(w: WalletDto): void {
    this.router.navigate(['/wallets', w.id]);
  }

  openShare(w: WalletDto): void {
    this.menuWalletId.set(null);
    this.router.navigate(['/wallets', w.id, 'share']);
  }

  async remove(w: WalletDto): Promise<void> {
    if (!(await this.tg.confirm(`លុបកាបូប "${w.name}"? ប្រតិបត្តិការនឹងលែងភ្ជាប់នឹងកាបូបនេះ។`))) return;
    this.menuWalletId.set(null);
    this.api.deleteWallet(w.id).subscribe({
      next: () => this.load(),
      error: (e) => {
        const message = e?.error?.error === 'A wallet with transfer history cannot be deleted'
          ? 'មិនអាចលុបកាបូបដែលមានប្រវត្តិផ្ទេរប្រាក់បានទេ'
          : (e?.error?.error || 'លុបមិនបាន');
        this.tg.alert(message);
      },
    });
  }
}
