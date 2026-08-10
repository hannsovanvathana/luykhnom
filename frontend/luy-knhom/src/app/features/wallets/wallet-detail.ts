import { Component, OnInit, computed, inject, signal, ChangeDetectionStrategy } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';
import { ApiService } from '../../core/api.service';
import { PrefsService } from '../../core/prefs.service';
import { Currency, Money, WalletActivityDto, WalletDto } from '../../core/models';
import { formatMinor } from '../../core/money';
import { categoryIconSvg } from '../../core/category-icon';
import { forkJoin } from 'rxjs';

/**
 * Full-page wallet detail (route /wallets/:id) — replaces the old bottom sheet.
 * Tapping a wallet pushes this page; back returns to the list.
 */
@Component({
  selector: 'app-wallet-detail',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DatePipe, FormsModule],
  template: `
    <header class="wd-bar">
      <button class="wd-bar__back" type="button" (click)="back()" aria-label="ត្រឡប់ទៅបញ្ជីកាបូប">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" width="20" height="20"><polyline points="15 18 9 12 15 6"/></svg>
      </button>
      <h1 class="wd-bar__title">{{ wallet()?.name || 'កាបូប' }}</h1>
      @if (wallet() && !wallet()?.isShared) {
        <button class="wd-bar__edit" type="button" (click)="editWallet()" aria-label="កែកាបូប">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" width="18" height="18"><path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>
        </button>
      } @else {
        <span class="wd-bar__spacer"></span>
      }
    </header>

    @if (loading()) {
      <div class="wd-skeleton card" aria-label="កំពុងផ្ទុក">
        <div class="skeleton wd-skeleton__label"></div>
        <div class="skeleton wd-skeleton__amount"></div>
        <div class="skeleton wd-skeleton__flow"></div>
      </div>
    } @else if (error()) {
      <div class="error-state" role="alert">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" width="34" height="34"><circle cx="12" cy="12" r="9"/><path d="M12 8v5"/><path d="M12 17h.01"/></svg>
        <strong>រកមិនឃើញព័ត៌មានកាបូប</strong>
        <span>ព័ត៌មានអាចត្រូវបានលុប ឬអ៊ីនធឺណិតបានដាច់។</span>
        <button class="btn btn--primary" type="button" (click)="load()">ព្យាយាមម្ដងទៀត</button>
      </div>
    } @else {
      <section class="wd-balance card" aria-label="សមតុល្យកាបូប">
        <div class="wd-balance__top">
          <span>សមតុល្យបច្ចុប្បន្ន</span>
          <div class="currency-tabs" role="group" aria-label="ជ្រើសរើសរូបិយប័ណ្ណ">
            @for (cur of currencies; track cur) {
              <button type="button" [class.currency-tabs__button--active]="selectedCurrency() === cur" (click)="selectCurrency(cur)">
                {{ cur === 'KHR' ? '៛ KHR' : '$ USD' }}
              </button>
            }
          </div>
        </div>
        <div class="money wd-balance__amount" [class.money--expense]="balance(selectedCurrency()) < 0">
          {{ fmtMinor(balance(selectedCurrency()), selectedCurrency()) }}
        </div>
        <div class="wd-balance__formula">សមតុល្យ = ប្រាក់ចូល − ប្រាក់ចេញ</div>
        <div class="wd-flows">
          <div>
            <span class="wd-flows__icon wd-flows__icon--in">↓</span>
            <span class="wd-flows__main"><small>ប្រាក់ចូលសរុប</small><strong class="money money--income">+{{ fmtMinor(totalIn(selectedCurrency()), selectedCurrency()) }}</strong></span>
          </div>
          <div>
            <span class="wd-flows__icon wd-flows__icon--out">↑</span>
            <span class="wd-flows__main"><small>ប្រាក់ចេញសរុប</small><strong class="money money--expense">−{{ fmtMinor(totalOut(selectedCurrency()), selectedCurrency()) }}</strong></span>
          </div>
        </div>
      </section>

      @if (wallet()?.isShared) {
        <div class="shared-note">កាបូបនេះត្រូវបានចែករំលែកជាមួយអ្នក។ អ្នកអាចមើលសកម្មភាព ប៉ុន្តែមិនអាចកែ ឬលុបបានទេ។</div>
      }

      <div class="wd-section-head">
        <h2>ប្រតិបត្តិការ</h2>
        <span>{{ txnsForCurrency().length }} ប្រតិបត្តិការ</span>
      </div>
      @if (txnsForCurrency().length > 5) {
        <input class="field wd-search" [ngModel]="query()" (ngModelChange)="query.set($event)" placeholder="ស្វែងរកតាមប្រភេទ ឬចំណាំ…" aria-label="ស្វែងរកប្រតិបត្តិការ">
      }
      @if (filtered().length === 0) {
        <div class="empty">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" width="40" height="40"><rect x="4" y="3" width="16" height="18" rx="2"/><line x1="8" y1="9" x2="16" y2="9"/><line x1="8" y1="13" x2="13" y2="13"/></svg>
          <p>{{ query() ? 'គ្មានលទ្ធផលដែលត្រូវគ្នាទេ' : 'មិនទាន់មានប្រតិបត្តិការជា ' + selectedCurrency() + ' ក្នុងកាបូបនេះទេ' }}</p>
        </div>
      } @else {
        <div class="list">
          @for (t of filtered(); track t.key) {
            <div class="row hairline-b">
              <div class="row__chip" [class.row__chip--income]="isIn(t)" [class.row__chip--expense]="!isIn(t)" [innerHTML]="icon(t)"></div>
              <div class="row__main">
                <div class="row__cat">{{ activityLabel(t) }}</div>
                <div class="row__date">{{ t.occurredAt | date:'d MMM y' }} @if (t.note) { · {{ t.note }} }</div>
              </div>
              <div class="money row__amount" [class.money--income]="isIn(t)" [class.money--expense]="!isIn(t)">
                {{ isIn(t) ? '+' : '−' }}{{ fmt(t.amount) }}
              </div>
            </div>
          }
        </div>
      }
    }
  `,
  styles: [`
    :host { display:block; padding:var(--space-4); max-width:600px; margin:0 auto; width:100%; }
    .wd-bar { display:flex; align-items:center; gap:var(--space-3); margin-bottom:var(--space-4); }
    .wd-bar__back, .wd-bar__edit {
      display:flex; align-items:center; justify-content:center; width:40px; height:40px;
      border:0.5px solid var(--hairline); border-radius:50%; background:var(--surface);
      color:var(--text); cursor:pointer; flex-shrink:0; transition:background .15s ease, transform .12s ease;
    }
    .wd-bar__back:active, .wd-bar__edit:active { transform:scale(0.94); background:var(--bg); }
    .wd-bar__edit { color:var(--accent); }
    .wd-bar__title { flex:1; min-width:0; font-size:20px; font-weight:600; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
    .wd-bar__spacer { width:40px; flex-shrink:0; }

    .wd-balance { padding:var(--space-5); margin-bottom:var(--space-4); }
    .wd-balance__top { display:flex; align-items:center; justify-content:space-between; gap:var(--space-3); color:var(--text-muted); font-size:12.5px; }
    .wd-balance__amount { margin-top:var(--space-4); font-size:clamp(32px,10vw,42px); font-weight:600; line-height:1.15; text-align:left; overflow-wrap:anywhere; white-space:normal; }
    .wd-balance__formula { margin-top:4px; color:var(--text-muted); font-size:11.5px; }
    .currency-tabs { display:flex; padding:3px; border-radius:999px; background:var(--surface-2); flex-shrink:0; }
    .currency-tabs button { min-height:33px; padding:0 10px; border:0; border-radius:999px; background:transparent; color:var(--text-muted); font:500 11px var(--font-app); cursor:pointer; }
    .currency-tabs .currency-tabs__button--active { background:var(--surface); color:var(--text); box-shadow:0 1px 3px rgba(0,0,0,.08); }
    .wd-flows { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:var(--space-2); margin-top:var(--space-5); padding-top:var(--space-4); border-top:0.5px solid var(--hairline); }
    .wd-flows > div { display:flex; align-items:center; gap:8px; min-width:0; }
    .wd-flows__icon { width:30px; height:30px; display:flex; align-items:center; justify-content:center; border-radius:10px; flex-shrink:0; font-size:17px; }
    .wd-flows__icon--in { background:var(--success-soft); color:var(--success); }
    .wd-flows__icon--out { background:var(--danger-soft); color:var(--danger); }
    .wd-flows__main { min-width:0; display:flex; flex-direction:column; }
    .wd-flows small { color:var(--text-muted); font-size:10.5px; line-height:1.4; }
    .wd-flows strong { overflow:hidden; text-overflow:ellipsis; font-size:12px; text-align:left; }
    .shared-note { padding:11px 14px; margin-bottom:var(--space-4); border-radius:var(--radius-md); background:var(--accent-soft); color:var(--text-muted); font-size:11.5px; line-height:1.7; }
    .wd-section-head { display:flex; align-items:baseline; justify-content:space-between; margin:0 2px var(--space-2); }
    .wd-section-head h2 { font-size:15px; }
    .wd-section-head span { color:var(--text-muted); font-size:11.5px; }
    .wd-search { margin-bottom:var(--space-2); }
    .empty {
      display:flex; flex-direction:column; align-items:center; gap:var(--space-3);
      padding:var(--space-6); color:var(--text-muted); text-align:center; font-size:14px; line-height:1.7;
      background:var(--surface); border:0.5px solid var(--hairline); border-radius:var(--radius-lg);
    }
    .list { background:var(--surface); border:0.5px solid var(--hairline); border-radius:var(--radius-lg); overflow:hidden; }
    .row { display:flex; align-items:center; gap:var(--space-3); padding:13px var(--space-4); }
    .row:last-child { border-bottom:none; }
    .row__chip { width:40px; height:40px; border-radius:12px; flex-shrink:0; display:inline-flex; align-items:center; justify-content:center; }
    .row__chip svg { width:20px; height:20px; display:block; }
    .row__chip--income { background:var(--success-soft); color:var(--success); }
    .row__chip--expense { background:var(--danger-soft); color:var(--danger); }
    .row__main { flex:1; min-width:0; display:flex; flex-direction:column; gap:2px; }
    .row__cat { font-size:14px; font-weight:500; line-height:1.4; }
    .row__date { font-size:12px; color:var(--text-muted); }
    .row__amount { max-width:38%; overflow:hidden; text-overflow:ellipsis; font-size:13px; font-weight:600; }
    .error-state { min-height:260px; display:flex; flex-direction:column; align-items:center; justify-content:center; gap:var(--space-2); padding:var(--space-6); border:0.5px solid var(--hairline); border-radius:var(--radius-lg); background:var(--surface); color:var(--text-muted); text-align:center; font-size:13px; }
    .error-state svg { color:var(--danger); }
    .error-state strong { color:var(--text); font-size:15px; }
    .error-state .btn { width:auto; margin-top:var(--space-2); }
    .wd-skeleton { padding:var(--space-5); }
    .wd-skeleton__label { width:35%; height:13px; }
    .wd-skeleton__amount { width:60%; height:40px; margin-top:var(--space-4); }
    .wd-skeleton__flow { height:56px; margin-top:var(--space-5); }
    @media (max-width:370px) {
      .wd-balance__top { align-items:flex-start; flex-direction:column; }
      .wd-flows { grid-template-columns:1fr; }
    }
  `],
})
export class WalletDetailComponent implements OnInit {
  private api = inject(ApiService);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private sanitizer = inject(DomSanitizer);
  private prefs = inject(PrefsService);

  protected wallet = signal<WalletDto | null>(null);
  protected txns = signal<WalletActivityDto[]>([]);
  protected loading = signal(true);
  protected error = signal(false);
  protected query = signal('');
  protected selectedCurrency = signal<Currency>(this.prefs.currency());
  protected readonly currencies: Currency[] = ['KHR', 'USD'];
  private id = 0;

  protected fmt = (m: Money) => formatMinor(m.amountMinor, m.currency);
  protected fmtMinor = (minor: number, currency: Currency) => formatMinor(minor, currency);
  protected txnsForCurrency = computed(() => this.txns().filter((t) => t.amount.currency === this.selectedCurrency()));
  protected filtered = computed(() => {
    const q = this.query().trim().toLowerCase();
    return this.txnsForCurrency().filter((t) =>
      !q || this.activityLabel(t).toLowerCase().includes(q) || (t.note ?? '').toLowerCase().includes(q));
  });
  icon(t: WalletActivityDto): SafeHtml {
    return this.sanitizer.bypassSecurityTrustHtml(categoryIconSvg(t.categoryNameKh, this.isIn(t) ? 'Income' : 'Expense'));
  }
  protected isIn(t: WalletActivityDto): boolean { return t.kind === 'Deposit' || t.kind === 'TransferIn'; }
  protected activityLabel(t: WalletActivityDto): string {
    if (t.categoryNameKh) return t.categoryNameKh;
    return ({ Deposit: 'ចំណូល', Withdrawal: 'ចំណាយ', TransferIn: 'ផ្ទេរចូល', TransferOut: 'ផ្ទេរចេញ' })[t.kind];
  }
  protected balance(cur: Currency): number { return this.wallet()?.balances.find((b) => b.currency === cur)?.amountMinor ?? 0; }
  protected totalIn(cur: Currency): number { return this.txns().filter((t) => t.amount.currency === cur && this.isIn(t)).reduce((s, t) => s + t.amount.amountMinor, 0); }
  protected totalOut(cur: Currency): number { return this.txns().filter((t) => t.amount.currency === cur && !this.isIn(t)).reduce((s, t) => s + t.amount.amountMinor, 0); }

  ngOnInit(): void {
    this.id = Number(this.route.snapshot.paramMap.get('id'));
    this.load();
  }

  protected load(): void {
    if (!Number.isFinite(this.id) || this.id <= 0) { this.error.set(true); this.loading.set(false); return; }
    this.loading.set(true);
    this.error.set(false);
    forkJoin({ wallets: this.api.listWallets(), activities: this.api.walletTransactions(this.id) }).subscribe({
      next: ({ wallets, activities }) => {
        const wallet = wallets.find((w) => w.id === this.id) ?? null;
        this.wallet.set(wallet);
        this.txns.set(activities);
        this.error.set(wallet === null);
        this.loading.set(false);
      },
      error: () => { this.error.set(true); this.loading.set(false); },
    });
  }

  protected selectCurrency(currency: Currency): void { this.selectedCurrency.set(currency); this.prefs.setCurrency(currency); this.query.set(''); }
  protected editWallet(): void { this.router.navigate(['/wallets', this.id, 'edit']); }
  back(): void { this.router.navigateByUrl('/wallets'); }
}
