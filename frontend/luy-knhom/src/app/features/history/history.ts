import { Component, OnInit, computed, inject, signal, ChangeDetectionStrategy } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';
import { ApiService } from '../../core/api.service';
import { CategoryDto, Currency, TransactionDto, TxType, WalletDto } from '../../core/models';
import { formatMinor, formatMoney } from '../../core/money';
import { categoryIconSvg } from '../../core/category-icon';
import { financeMonthKey } from '../../core/finance-date';

type TypeFilter = 'All' | TxType;

@Component({
  selector: 'app-history',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, DatePipe],
  template: `
    <div class="app-bar">
      <span class="app-bar__title">ប្រវត្តិ</span>
    </div>

    <!-- month switcher -->
    <div class="month card">
      <button class="month__nav" (click)="shiftMonth(-1)" aria-label="prev">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" width="18" height="18"><polyline points="15 18 9 12 15 6"/></svg>
      </button>
      <div class="month__label">{{ monthDate() | date:'MMMM yyyy' }}</div>
      <button class="month__nav" (click)="shiftMonth(1)" [disabled]="atCurrentMonth()" aria-label="next">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" width="18" height="18"><polyline points="9 18 15 12 9 6"/></svg>
      </button>
    </div>

    <!-- type filter -->
    <div class="seg">
      <button class="seg__b" [class.seg__b--on]="typeFilter() === 'All'" (click)="typeFilter.set('All')">ទាំងអស់</button>
      <button class="seg__b" [class.seg__b--income]="typeFilter() === 'Income'" (click)="typeFilter.set('Income')">ចំណូល</button>
      <button class="seg__b" [class.seg__b--expense]="typeFilter() === 'Expense'" (click)="typeFilter.set('Expense')">ចំណាយ</button>
    </div>

    <div class="seg currency-filter" aria-label="Filter by currency">
      <button class="seg__b" [class.seg__b--on]="currencyFilter() === 'ALL'" (click)="currencyFilter.set('ALL')">ទាំងអស់</button>
      <button class="seg__b" [class.seg__b--on]="currencyFilter() === 'KHR'" (click)="currencyFilter.set('KHR')">KHR</button>
      <button class="seg__b" [class.seg__b--on]="currencyFilter() === 'USD'" (click)="currencyFilter.set('USD')">USD</button>
    </div>

    <!-- search + category -->
    <input class="field search" [ngModel]="query()" (ngModelChange)="query.set($event)" placeholder="ស្វែងរក​ចំណាំ…" />

    <div class="chips">
      <button class="chip" [class.chip--on]="categoryId() === null" (click)="categoryId.set(null)">គ្រប់ប្រភេទ</button>
      @for (c of usedCategories(); track c.id) {
        <button class="chip" [class.chip--on]="categoryId() === c.id" (click)="categoryId.set(c.id)">{{ c.nameKh }}</button>
      }
    </div>
    @if (wallets().length) {
      <div class="chips wallet-chips" aria-label="Filter by wallet">
        <button class="chip" [class.chip--on]="walletId() === null" (click)="walletId.set(null)">គ្រប់កាបូប</button>
        @for (w of wallets(); track w.id) {
          <button class="chip" [class.chip--on]="walletId() === w.id" (click)="walletId.set(w.id)">{{ w.name }}</button>
        }
      </div>
    }

    @if (loading()) {
      <p class="muted">កំពុងផ្ទុក…</p>
    } @else if (filtered().length === 0) {
      <div class="empty">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" width="40" height="40"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
        <p>គ្មានប្រតិបត្តិការ</p>
      </div>
    } @else {
      <div class="sumbar">
        <span>{{ filtered().length }} ប្រតិបត្តិការ</span>
        <span class="sumbar__totals">
          @for (s of totals(); track s.currency) {
            <span><span class="money money--income">+{{ fmt(s.income, s.currency) }}</span> <span class="money money--expense">−{{ fmt(s.expense, s.currency) }}</span></span>
          }
        </span>
      </div>
      <div class="list">
        @for (t of filtered(); track t.id) {
          <button class="row hairline-b" (click)="edit(t)" [disabled]="t.isTransfer">
            <div class="row__chip row__chip--{{ t.type.toLowerCase() }}" [innerHTML]="getIcon(t)"></div>
            <div class="row__main">
              <div class="row__cat">{{ t.isTransfer ? 'ផ្ទេរប្រាក់' : (t.categoryNameKh || (t.type === 'Income' ? 'ចំណូល' : 'ចំណាយ')) }}</div>
              <div class="row__sub">
                <span>{{ t.occurredAt | date:'d MMM' }}</span>
                @if (t.note) { <span class="dot">·</span><span class="row__note">{{ t.note }}</span> }
              </div>
            </div>
            <div class="money" [class.money--income]="t.type === 'Income'" [class.money--expense]="t.type === 'Expense'">
              {{ t.type === 'Income' ? '+' : '−' }}{{ formatMoney(t.amount) }}
            </div>
          </button>
        }
      </div>
    }
  `,
  styles: [`
    :host { display:block; padding:var(--space-4); max-width:600px; margin:0 auto; width:100%; }

    .month { display:flex; align-items:center; justify-content:space-between; padding:8px 10px; margin-bottom:var(--space-3); }
    .month__label { font-weight:600; font-size:15px; }
    .month__nav {
      display:flex; align-items:center; justify-content:center; width:34px; height:34px;
      border:none; background:transparent; color:var(--text); border-radius:50%; cursor:pointer;
    }
    .month__nav:disabled { opacity:.3; cursor:not-allowed; }

    .search { margin:var(--space-3) 0; }
    .currency-filter { margin-top:var(--space-2); }

    .chips { display:flex; gap:var(--space-2); overflow-x:auto; padding-bottom:var(--space-3); }
    .wallet-chips { padding-top:0; }
    .chip {
      flex:0 0 auto; border:0.5px solid var(--hairline); background:var(--surface); color:var(--text-muted);
      padding:7px 13px; border-radius:999px; font-size:12.5px; font-weight:500; cursor:pointer;
      font-family:var(--font-app); white-space:nowrap; transition:all .15s;
    }
    .chip--on { background:var(--accent-soft); color:var(--accent); border-color:transparent; }

    .muted { color:var(--text-muted); font-size:14px; padding:var(--space-4) 0; text-align:center; }
    .sumbar { color:var(--text-muted); font-size:12px; margin:var(--space-2) 0; display:flex; flex-wrap:wrap; justify-content:space-between; gap:4px 12px; }
    .sumbar__totals { display:flex; flex-wrap:wrap; gap:4px 12px; }

    .list { background:var(--surface); border:0.5px solid var(--hairline); border-radius:var(--radius-lg); overflow:hidden; }
    .row {
      display:flex; align-items:center; gap:var(--space-3); padding:13px var(--space-4);
      width:100%; border:none; border-bottom:0.5px solid var(--hairline); background:transparent;
      text-align:left; cursor:pointer; font-family:var(--font-app); transition:background .1s;
    }
    .row:last-child { border-bottom:none; }
    .row:disabled { cursor:default; opacity:1; }
    .row:active { background:var(--bg); }
    .row__chip {
      width:40px; height:40px; border-radius:12px; flex-shrink:0;
      display:inline-flex; align-items:center; justify-content:center;
    }
    .row__chip svg { width:20px; height:20px; display:block; }
    .row__chip--income { background:var(--success-soft); color:var(--success); }
    .row__chip--expense { background:var(--danger-soft); color:var(--danger); }
    .row__main { flex:1; min-width:0; display:flex; flex-direction:column; justify-content:center; gap:2px; }
    .row__cat { font-weight:500; font-size:14px; line-height:1.4; }
    .row__sub { color:var(--text-muted); font-size:12px; display:flex; align-items:center; gap:4px; }
    .row__note { overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
    .dot { opacity:.4; }
  `],
})
export class HistoryComponent implements OnInit {
  private api = inject(ApiService);
  private router = inject(Router);
  private sanitizer = inject(DomSanitizer);
  protected formatMoney = formatMoney;

  protected monthDate = signal<Date>(new Date());
  protected typeFilter = signal<TypeFilter>('All');
  protected categoryId = signal<number | null>(null);
  protected currencyFilter = signal<'ALL' | Currency>('ALL');
  protected query = signal('');
  protected loading = signal(true);
  protected txs = signal<TransactionDto[]>([]);
  protected wallets = signal<WalletDto[]>([]);
  protected walletId = signal<number | null>(null);

  private monthStr = computed(() => financeMonthKey(this.monthDate()));

  protected atCurrentMonth = computed(() => this.monthStr() >= financeMonthKey());

  protected usedCategories = computed<CategoryDto[]>(() => {
    const seen = new Map<number, CategoryDto>();
    for (const t of this.txs()) {
      if (t.categoryId != null && !seen.has(t.categoryId)) {
        seen.set(t.categoryId, {
          id: t.categoryId, nameKh: t.categoryNameKh || '', nameEn: t.categoryNameEn || '', type: t.type,
        });
      }
    }
    return [...seen.values()];
  });

  protected filtered = computed(() => {
    const tf = this.typeFilter();
    const cat = this.categoryId();
    const cur = this.currencyFilter();
    const walletId = this.walletId();
    const q = this.query().trim().toLowerCase();
    return this.txs().filter((t) => {
      if (tf !== 'All' && t.type !== tf) return false;
      if (cat !== null && t.categoryId !== cat) return false;
      if (cur !== 'ALL' && t.amount.currency !== cur) return false;
      if (walletId !== null && t.walletId !== walletId) return false;
      if (q && !(t.note || '').toLowerCase().includes(q) && !(t.categoryNameKh || '').toLowerCase().includes(q)) return false;
      return true;
    });
  });

  protected totals = computed(() => (['KHR', 'USD'] as Currency[]).map((currency) => ({
    currency,
    income: this.filtered().filter((t) => t.amount.currency === currency && t.type === 'Income').reduce((s, t) => s + t.amount.amountMinor, 0),
    expense: this.filtered().filter((t) => t.amount.currency === currency && t.type === 'Expense').reduce((s, t) => s + t.amount.amountMinor, 0),
  })).filter((s) => s.income !== 0 || s.expense !== 0));
  protected fmt = (minor: number, currency: Currency) => formatMinor(minor, currency);

  ngOnInit(): void {
    this.load();
    this.api.listWallets().subscribe({ next: (wallets) => this.wallets.set(wallets), error: () => {} });
  }

  private load(): void {
    this.loading.set(true);
    this.api.listTransactions(this.monthStr()).subscribe({
      next: (t) => {
        this.txs.set(t);
        this.loading.set(false);
      },
      error: () => this.loading.set(false),
    });
  }

  shiftMonth(delta: number): void {
    if (delta > 0 && this.atCurrentMonth()) return;
    const d = new Date(this.monthDate());
    d.setMonth(d.getMonth() + delta);
    this.monthDate.set(d);
    this.categoryId.set(null);
    this.load();
  }

  // bypassSecurityTrustHtml so Angular doesn't strip the inline SVG. Source is
  // hard-coded in category-icon.ts, never user input.
  getIcon(t: TransactionDto): SafeHtml {
    return this.sanitizer.bypassSecurityTrustHtml(categoryIconSvg(t.categoryNameKh, t.type));
  }

  edit(t: TransactionDto): void { this.router.navigate(['/edit', t.id]); }
}
