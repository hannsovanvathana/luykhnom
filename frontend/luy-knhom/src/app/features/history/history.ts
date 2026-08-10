import { Component, OnInit, computed, inject, signal, ChangeDetectionStrategy } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';
import { ApiService } from '../../core/api.service';
import { TelegramService } from '../../core/telegram.service';
import { CategoryDto, Currency, TransactionDto, TxType, WalletDto } from '../../core/models';
import { formatMinor, formatMoney } from '../../core/money';
import { categoryIconSvg } from '../../core/category-icon';
import { financeDateKey, financeMonthKey } from '../../core/finance-date';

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

    <div class="date-range card" aria-label="Filter transactions by date">
      <label>
        <span>ពីថ្ងៃ</span>
        <input type="date" [ngModel]="dateFrom()" (ngModelChange)="setDateFrom($event)"
          [min]="monthMin()" [max]="dateTo() || monthMax()" />
      </label>
      <span class="date-range__arrow" aria-hidden="true">→</span>
      <label>
        <span>ដល់ថ្ងៃ</span>
        <input type="date" [ngModel]="dateTo()" (ngModelChange)="setDateTo($event)"
          [min]="dateFrom() || monthMin()" [max]="monthMax()" />
      </label>
      @if (dateFrom() || dateTo()) {
        <button class="date-range__clear" type="button" (click)="clearDates()" aria-label="Clear date filter">សម្អាត</button>
      }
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

    @if (actionError()) {
      <div class="action-error" role="alert">{{ actionError() }}</div>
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
          <div class="swipe-row hairline-b">
            @if (canDelete(t)) {
              <button class="swipe-delete" type="button" (click)="remove(t)" [disabled]="deletingId() === t.id">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" width="20" height="20"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>
                <span>លុប</span>
              </button>
            }
            <article class="row" [class.row--dragging]="draggingId() === t.id" [style.transform]="rowTransform(t)"
              (pointerdown)="swipeStart($event, t)" (pointermove)="swipeMove($event, t)"
              (pointerup)="swipeEnd(t)" (pointercancel)="swipeCancel()">
              <button class="row__open" type="button" (click)="edit(t)" [disabled]="!canEdit(t)">
                <div class="row__chip row__chip--{{ t.type.toLowerCase() }}" [innerHTML]="getIcon(t)"></div>
                <div class="row__main">
                  <div class="row__cat">{{ transactionLabel(t) }}</div>
                  <div class="row__sub">
                    <span>{{ t.occurredAt | date:'d MMM' }}</span>
                    @if (t.note) { <span class="dot">·</span><span class="row__note">{{ t.note }}</span> }
                  </div>
                </div>
                <div class="money" [class.money--income]="t.type === 'Income'" [class.money--expense]="t.type === 'Expense'">
                  {{ t.type === 'Income' ? '+' : '−' }}{{ formatMoney(t.amount) }}
                </div>
              </button>
              @if (canManage(t)) {
                <div class="row__actions">
                  <button type="button" (click)="edit(t)" [disabled]="!canEdit(t)" aria-label="Edit transaction">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" width="18" height="18"><path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>
                  </button>
                  <button class="row__delete" type="button" (click)="remove(t)" [disabled]="!canDelete(t) || deletingId() === t.id" aria-label="Delete transaction">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" width="18" height="18"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>
                  </button>
                </div>
              }
            </article>
          </div>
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

    .date-range {
      display:grid; grid-template-columns:minmax(0,1fr) auto minmax(0,1fr) auto;
      align-items:end; gap:8px; padding:12px; margin-bottom:var(--space-3);
    }
    .date-range label { min-width:0; display:flex; flex-direction:column; gap:4px; color:var(--text-muted); font-size:11px; }
    .date-range input {
      width:100%; min-height:42px; padding:7px 9px; border:0.5px solid var(--hairline);
      border-radius:10px; background:var(--surface-2); color:var(--text); font-size:14px;
    }
    .date-range__arrow { align-self:center; color:var(--text-muted); }
    .date-range__clear {
      min-height:42px; padding:0 10px; border:0; border-radius:10px;
      background:var(--danger-soft); color:var(--danger); font-size:12px; cursor:pointer;
    }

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

    .action-error { margin-bottom:var(--space-3); padding:10px 12px; border-radius:var(--radius-md); background:var(--danger-soft); color:var(--danger); font-size:12px; }
    .muted { color:var(--text-muted); font-size:14px; padding:var(--space-4) 0; text-align:center; }
    .sumbar { color:var(--text-muted); font-size:12px; margin:var(--space-2) 0; display:flex; flex-wrap:wrap; justify-content:space-between; gap:4px 12px; }
    .sumbar__totals { display:flex; flex-wrap:wrap; gap:4px 12px; }

    .list { background:var(--surface); border:0.5px solid var(--hairline); border-radius:var(--radius-lg); overflow:hidden; }
    .swipe-row { position:relative; overflow:hidden; background:var(--danger); }
    .swipe-row:last-child { border-bottom:0; }
    .swipe-delete {
      position:absolute; inset:0 0 0 auto; width:88px; display:flex; flex-direction:column;
      align-items:center; justify-content:center; gap:3px; border:0; background:var(--danger);
      color:#fff; font:500 12px var(--font-app); cursor:pointer;
    }
    .swipe-delete:disabled { opacity:.55; }
    .row {
      position:relative; z-index:1; display:flex; align-items:stretch; width:100%;
      background:var(--surface); touch-action:pan-y; transition:transform .18s ease;
    }
    .row--dragging { transition:none; }
    .row__open {
      flex:1; min-width:0; display:flex; align-items:center; gap:var(--space-3);
      padding:13px 8px 13px var(--space-4); border:0; background:transparent;
      color:var(--text); text-align:left; cursor:pointer; font-family:var(--font-app); transition:background .1s;
    }
    .row__open:disabled { cursor:default; opacity:1; }
    .row__open:active { background:var(--bg); }
    .row__actions {
      width:48px; flex:0 0 48px; display:flex; flex-direction:column; justify-content:center;
      border-left:0.5px solid var(--hairline); background:var(--surface-2);
    }
    .row__actions button {
      flex:1; min-height:44px; display:flex; align-items:center; justify-content:center;
      border:0; background:transparent; color:var(--accent); cursor:pointer;
    }
    .row__actions button + button { border-top:0.5px solid var(--hairline); }
    .row__actions .row__delete { color:var(--danger); }
    .row__actions button:disabled { opacity:.35; cursor:wait; }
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
    @media (max-width:420px) {
      .date-range { grid-template-columns:minmax(0,1fr) auto minmax(0,1fr); }
      .date-range__clear { grid-column:1 / -1; min-height:44px; }
      .row__open { gap:8px; padding-left:12px; }
      .row__chip { width:36px; height:36px; }
    }
  `],
})
export class HistoryComponent implements OnInit {
  private api = inject(ApiService);
  private router = inject(Router);
  private sanitizer = inject(DomSanitizer);
  private tg = inject(TelegramService);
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
  protected dateFrom = signal('');
  protected dateTo = signal('');
  protected deletingId = signal<number | null>(null);
  protected actionError = signal<string | null>(null);
  protected revealedId = signal<number | null>(null);
  protected draggingId = signal<number | null>(null);
  private dragOffset = signal(0);
  private swipeStartX = 0;
  private swipeStartY = 0;
  private swipeBase = 0;
  private swipeHorizontal = false;

  private monthStr = computed(() => financeMonthKey(this.monthDate()));
  protected monthMin = computed(() => `${this.monthStr()}-01`);
  protected monthMax = computed(() => {
    const [year, month] = this.monthStr().split('-').map(Number);
    const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
    return `${this.monthStr()}-${String(lastDay).padStart(2, '0')}`;
  });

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
    const dateFrom = this.dateFrom();
    const dateTo = this.dateTo();
    const q = this.query().trim().toLowerCase();
    return this.txs().filter((t) => {
      if (tf !== 'All' && t.type !== tf) return false;
      if (cat !== null && t.categoryId !== cat) return false;
      if (cur !== 'ALL' && t.amount.currency !== cur) return false;
      if (walletId !== null && t.walletId !== walletId) return false;
      const transactionDate = financeDateKey(new Date(t.occurredAt));
      if (dateFrom && transactionDate < dateFrom) return false;
      if (dateTo && transactionDate > dateTo) return false;
      if (q
          && !(t.note || '').toLowerCase().includes(q)
          && !(t.categoryNameKh || '').toLowerCase().includes(q)
          && !(t.categoryNameEn || '').toLowerCase().includes(q)) return false;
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
    this.clearDates();
    this.load();
  }

  setDateFrom(value: string): void {
    this.dateFrom.set(value || '');
    if (value && this.dateTo() && value > this.dateTo()) this.dateTo.set(value);
  }

  setDateTo(value: string): void {
    this.dateTo.set(value || '');
    if (value && this.dateFrom() && value < this.dateFrom()) this.dateFrom.set(value);
  }

  clearDates(): void {
    this.dateFrom.set('');
    this.dateTo.set('');
  }

  // bypassSecurityTrustHtml so Angular doesn't strip the inline SVG. Source is
  // hard-coded in category-icon.ts, never user input.
  getIcon(t: TransactionDto): SafeHtml {
    return this.sanitizer.bypassSecurityTrustHtml(categoryIconSvg(t.categoryNameKh, t.type));
  }

  protected canEdit(t: TransactionDto): boolean {
    return t.canEdit ?? (!t.isTransfer || t.sourceKind === 'OpeningBalance' || t.note === 'សមតុល្យដើម');
  }

  protected canDelete(t: TransactionDto): boolean {
    return t.canDelete ?? (!t.isTransfer || t.sourceKind === 'OpeningBalance' || t.note === 'សមតុល្យដើម');
  }

  protected canManage(t: TransactionDto): boolean { return this.canEdit(t) || this.canDelete(t); }

  protected transactionLabel(t: TransactionDto): string {
    if (t.sourceKind === 'OpeningBalance' || (t.isTransfer && t.note === 'សមតុល្យដើម')) return 'សមតុល្យដើម';
    if (t.isTransfer) return 'ផ្ទេរប្រាក់';
    return t.categoryNameKh || (t.type === 'Income' ? 'ចំណូល' : 'ចំណាយ');
  }

  protected rowTransform(t: TransactionDto): string {
    if (this.draggingId() === t.id) return `translateX(${this.dragOffset()}px)`;
    return this.revealedId() === t.id ? 'translateX(-88px)' : 'translateX(0)';
  }

  protected swipeStart(event: PointerEvent, t: TransactionDto): void {
    if (!this.canManage(t) || event.button !== 0) return;
    if ((event.target as HTMLElement).closest('.row__actions')) return;
    this.draggingId.set(t.id);
    this.swipeStartX = event.clientX;
    this.swipeStartY = event.clientY;
    this.swipeBase = this.revealedId() === t.id ? -88 : 0;
    this.dragOffset.set(this.swipeBase);
    this.swipeHorizontal = false;
    (event.currentTarget as HTMLElement).setPointerCapture?.(event.pointerId);
  }

  protected swipeMove(event: PointerEvent, t: TransactionDto): void {
    if (this.draggingId() !== t.id) return;
    const dx = event.clientX - this.swipeStartX;
    const dy = event.clientY - this.swipeStartY;
    if (!this.swipeHorizontal && Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) {
      this.swipeCancel();
      return;
    }
    if (!this.swipeHorizontal && Math.abs(dx) > 8 && Math.abs(dx) > Math.abs(dy)) this.swipeHorizontal = true;
    if (!this.swipeHorizontal) return;
    event.preventDefault();
    this.dragOffset.set(Math.max(-88, Math.min(0, this.swipeBase + dx)));
  }

  protected swipeEnd(t: TransactionDto): void {
    if (this.draggingId() !== t.id) return;
    this.revealedId.set(this.dragOffset() <= -44 ? t.id : null);
    this.draggingId.set(null);
    this.dragOffset.set(0);
  }

  protected swipeCancel(): void {
    this.draggingId.set(null);
    this.dragOffset.set(0);
  }

  edit(t: TransactionDto): void {
    if (this.revealedId() === t.id) {
      this.revealedId.set(null);
      return;
    }
    if (this.canEdit(t)) this.router.navigate(['/edit', t.id]);
  }

  async remove(t: TransactionDto): Promise<void> {
    if (!this.canDelete(t) || this.deletingId() !== null) return;
    const label = t.categoryNameKh || t.categoryNameEn || (t.type === 'Income' ? 'ចំណូល' : 'ចំណាយ');
    const confirmed = await this.tg.confirm(`លុប ${label} ${formatMoney(t.amount)} នៅថ្ងៃទី ${financeDateKey(new Date(t.occurredAt))}?`);
    if (!confirmed) return;

    this.deletingId.set(t.id);
    this.actionError.set(null);
    this.api.deleteTransaction(t.id).subscribe({
      next: () => {
        this.txs.update((transactions) => transactions.filter((item) => item.id !== t.id));
        this.revealedId.set(null);
        this.deletingId.set(null);
        this.tg.haptic();
      },
      error: (error) => {
        this.deletingId.set(null);
        this.actionError.set(error?.error?.error || `លុបមិនបាន (${error?.status ?? 0})`);
      },
    });
  }
}
