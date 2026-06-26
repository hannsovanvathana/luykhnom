import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { ApiService } from '../../core/api.service';
import { Currency, TransactionDto, TxType } from '../../core/models';
import { formatMinor } from '../../core/money';

interface Slice {
  label: string;
  amount: number;
  pct: number;
  color: string;
  // donut geometry
  dash: number;
  offset: number;
}

// Restrained palette — accent-led, muted (no neon rainbow).
const PALETTE = ['#4f7bff', '#17996b', '#df5b43', '#d9921a', '#6b5bff', '#0ea5a5', '#8a8a90', '#c2557e'];
const C = 2 * Math.PI * 42; // circumference for r=42

@Component({
  selector: 'app-insights',
  imports: [DatePipe],
  template: `
    <div class="app-bar">
      <span class="app-bar__title">ស្ថិតិ</span>
    </div>

    <div class="month card">
      <button class="month__nav" (click)="shiftMonth(-1)" aria-label="prev">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" width="18" height="18"><polyline points="15 18 9 12 15 6"/></svg>
      </button>
      <div class="month__label">{{ monthDate() | date:'MMMM yyyy' }}</div>
      <button class="month__nav" (click)="shiftMonth(1)" [disabled]="atCurrentMonth()" aria-label="next">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" width="18" height="18"><polyline points="9 18 15 12 9 6"/></svg>
      </button>
    </div>

    <div class="seg cur">
      <button class="seg__b" [class.seg__b--on]="currency() === 'KHR'" (click)="currency.set('KHR')">KHR</button>
      <button class="seg__b" [class.seg__b--on]="currency() === 'USD'" (click)="currency.set('USD')">USD</button>
    </div>

    @if (loading()) {
      <p class="muted">កំពុងផ្ទុក…</p>
    } @else if (slices().length === 0) {
      <div class="empty">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" width="40" height="40"><path d="M21.21 15.89A10 10 0 118 2.83"/><path d="M22 12A10 10 0 0012 2v10z"/></svg>
        <p>គ្មានចំណាយក្នុងខែនេះ</p>
      </div>
    } @else {
      <!-- income vs expense -->
      <div class="totals">
        <div class="totals__col">
          <div class="totals__label">ចំណូល</div>
          <div class="money money--income totals__val">{{ fmt(income()) }}</div>
        </div>
        <div class="totals__col">
          <div class="totals__label">ចំណាយ</div>
          <div class="money money--expense totals__val">{{ fmt(expense()) }}</div>
        </div>
      </div>

      <!-- donut -->
      <div class="donut card">
        <svg viewBox="0 0 100 100" class="donut__svg">
          <circle cx="50" cy="50" r="42" fill="none" stroke="var(--bg)" stroke-width="13" />
          @for (s of slices(); track s.label) {
            <circle cx="50" cy="50" r="42" fill="none" [attr.stroke]="s.color" stroke-width="13"
              [attr.stroke-dasharray]="s.dash + ' ' + (circ - s.dash)"
              [attr.stroke-dashoffset]="s.offset" stroke-linecap="butt"
              transform="rotate(-90 50 50)" />
          }
        </svg>
        <div class="donut__center">
          <div class="donut__c-label">ចំណាយសរុប</div>
          <div class="money donut__c-val">{{ fmt(expense()) }}</div>
        </div>
      </div>

      <!-- breakdown -->
      <h2 class="section-title">តាមប្រភេទ</h2>
      <div class="list card">
        @for (s of slices(); track s.label) {
          <div class="brow">
            <span class="brow__dot" [style.background]="s.color"></span>
            <div class="brow__main">
              <div class="brow__top">
                <span class="brow__name">{{ s.label }}</span>
                <span class="money brow__amt">{{ fmt(s.amount) }}</span>
              </div>
              <div class="brow__bar"><span [style.width.%]="s.pct" [style.background]="s.color"></span></div>
            </div>
            <span class="brow__pct">{{ s.pct.toFixed(0) }}%</span>
          </div>
        }
      </div>
    }
  `,
  styles: [`
    :host { display:block; padding:var(--space-4); }
    .month { display:flex; align-items:center; justify-content:space-between; padding:8px 10px; margin-bottom:var(--space-3); }
    .month__label { font-weight:600; font-size:15px; }
    .month__nav { display:flex; align-items:center; justify-content:center; width:34px; height:34px; border:none; background:transparent; color:var(--text); border-radius:50%; cursor:pointer; }
    .month__nav:disabled { opacity:.3; cursor:not-allowed; }
    .cur { margin-bottom:var(--space-4); }

    .muted { color:var(--text-muted); font-size:14px; padding:var(--space-4) 0; text-align:center; }

    .totals { display:flex; gap:var(--space-3); margin-bottom:var(--space-4); }
    .totals__col { flex:1; background:var(--surface); border-radius:var(--radius-md); padding:var(--space-3) var(--space-4); box-shadow:var(--shadow-sm); }
    .totals__label { font-size:12px; color:var(--text-muted); }
    .totals__val { font-size:17px; font-weight:600; text-align:left; }

    .donut { position:relative; display:flex; align-items:center; justify-content:center; padding:var(--space-5); margin-bottom:var(--space-2); }
    .donut__svg { width:200px; height:200px; }
    .donut__center { position:absolute; text-align:center; }
    .donut__c-label { font-size:11px; color:var(--text-muted); }
    .donut__c-val { font-size:20px; font-weight:600; text-align:center; }

    .list { padding:var(--space-2) var(--space-4); }
    .brow { display:flex; align-items:center; gap:var(--space-3); padding:11px 0; border-bottom:0.5px solid var(--hairline); }
    .brow:last-child { border-bottom:none; }
    .brow__dot { width:10px; height:10px; border-radius:3px; flex-shrink:0; }
    .brow__main { flex:1; min-width:0; }
    .brow__top { display:flex; justify-content:space-between; gap:var(--space-2); margin-bottom:5px; }
    .brow__name { font-size:13.5px; font-weight:500; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
    .brow__amt { font-size:13.5px; font-weight:600; }
    .brow__bar { height:6px; background:var(--bg); border-radius:99px; overflow:hidden; }
    .brow__bar span { display:block; height:100%; border-radius:99px; transition:width .4s ease; }
    .brow__pct { font-size:12px; color:var(--text-muted); width:34px; text-align:right; flex-shrink:0; }
  `],
})
export class InsightsComponent implements OnInit {
  private api = inject(ApiService);
  protected readonly circ = C;

  protected monthDate = signal<Date>(new Date());
  protected currency = signal<Currency>('KHR');
  protected loading = signal(true);
  protected txs = signal<TransactionDto[]>([]);

  private monthStr = computed(() => this.monthDate().toISOString().slice(0, 7));
  protected atCurrentMonth = computed(() => this.monthStr() >= new Date().toISOString().slice(0, 7));

  protected fmt = (minor: number) => formatMinor(minor, this.currency());

  private inCur = computed(() => this.txs().filter((t) => t.amount.currency === this.currency()));
  protected income = computed(() => this.sumOf('Income'));
  protected expense = computed(() => this.sumOf('Expense'));

  protected slices = computed<Slice[]>(() => {
    const total = this.expense();
    if (total <= 0) return [];
    const groups = new Map<string, number>();
    for (const t of this.inCur()) {
      if (t.type !== 'Expense') continue;
      const key = t.categoryNameKh || 'ផ្សេងៗ';
      groups.set(key, (groups.get(key) || 0) + t.amount.amountMinor);
    }
    const sorted = [...groups.entries()].sort((a, b) => b[1] - a[1]);
    let acc = 0;
    return sorted.map(([label, amount], i) => {
      const pct = (amount / total) * 100;
      const dash = (amount / total) * C;
      const slice: Slice = { label, amount, pct, color: PALETTE[i % PALETTE.length], dash, offset: -acc };
      acc += dash;
      return slice;
    });
  });

  private sumOf(type: TxType): number {
    return this.inCur().filter((t) => t.type === type).reduce((s, t) => s + t.amount.amountMinor, 0);
  }

  ngOnInit(): void { this.load(); }

  private load(): void {
    this.loading.set(true);
    this.api.listTransactions(this.monthStr()).subscribe((t) => {
      this.txs.set(t);
      this.loading.set(false);
    });
  }

  shiftMonth(delta: number): void {
    if (delta > 0 && this.atCurrentMonth()) return;
    const d = new Date(this.monthDate());
    d.setMonth(d.getMonth() + delta);
    this.monthDate.set(d);
    this.load();
  }
}
