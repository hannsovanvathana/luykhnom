import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { forkJoin } from 'rxjs';
import { ApiService } from '../../core/api.service';
import { Currency, SubscriptionDto, TransactionDto, TxType } from '../../core/models';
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
  imports: [DatePipe, FormsModule],
  template: `
    <div class="app-bar">
      <span class="app-bar__title">ស្ថិតិ</span>
      <span class="app-bar__spacer"></span>
      <button class="icon-btn" (click)="goReport()" aria-label="financial report" title="របាយការណ៍ហិរញ្ញវត្ថុ">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" width="20" height="20"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/><path d="M8 13h8M8 17h5"/></svg>
      </button>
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

    <!-- AI assistant -->
    <div class="ai card card--pad">
      <div class="ai__head">
        <span class="ai__title">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" width="16" height="16"><path d="M12 3l1.9 4.6L18.5 9l-4.6 1.9L12 15.5 10.1 10.9 5.5 9l4.6-1.4z"/><path d="M19 14l.7 1.7L21.5 16l-1.8.6L19 18.5l-.7-1.9L16.5 16l1.8-.3z"/></svg>
          ជំនួយការ AI
        </span>
        <button class="ai__gen" (click)="genSummary()" [disabled]="aiBusy()">
          {{ aiBusy() ? 'កំពុងវិភាគ…' : 'វិភាគចំណាយ' }}
        </button>
      </div>
      @if (aiSummary()) { <p class="ai__text">{{ aiSummary() }}</p> }
      <div class="ai__ask">
        <input class="ai__input" [(ngModel)]="question" (keyup.enter)="ask()"
          placeholder="សួរ AI… ឧ. ខែនេះខ្ញុំចាយលើអ្វីច្រើន?" />
        <button class="ai__send" (click)="ask()" [disabled]="askBusy() || !question.trim()">
          {{ askBusy() ? '…' : 'សួរ' }}
        </button>
      </div>
      @if (answer()) { <p class="ai__answer">{{ answer() }}</p> }
      @if (aiError()) { <p class="ai__err">{{ aiError() }}</p> }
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

      @if (expenseDeltaPct() !== null) {
        <div class="compare" [class.compare--up]="expenseDeltaPct()! > 0" [class.compare--down]="expenseDeltaPct()! < 0">
          @if (expenseDeltaPct()! > 0) {
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" width="15" height="15"><path d="M23 6l-9.5 9.5-5-5L1 18"/><path d="M17 6h6v6"/></svg>
            <span>ចំណាយច្រើនជាងខែមុន {{ expenseDeltaPct() }}%</span>
          } @else if (expenseDeltaPct()! < 0) {
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" width="15" height="15"><path d="M23 18l-9.5-9.5-5 5L1 6"/><path d="M17 18h6v-6"/></svg>
            <span>ចំណាយតិចជាងខែមុន {{ -expenseDeltaPct()! }}%</span>
          } @else {
            <span>ស្មើនឹងខែមុន</span>
          }
        </div>
      }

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

    @if (subscriptions().length > 0) {
      <h2 class="section-title">ការបង់ប្រចាំខែ (រកឃើញដោយ AI)</h2>
      <div class="list card">
        @for (s of subscriptions(); track s.name + s.amountMinor + s.currency) {
          <div class="brow">
            <div class="brow__main">
              <div class="brow__top">
                <span class="brow__name">{{ s.name }}</span>
                <span class="money brow__amt">{{ fmtCur(s.amountMinor, s.currency) }}</span>
              </div>
              <div class="sub__meta">ចុងក្រោយ {{ s.lastPaidAt | date:'d MMM' }} · បានឃើញ {{ s.timesSeen }} ដង</div>
            </div>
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

    .compare { display:flex; align-items:center; gap:6px; font-size:12.5px; color:var(--text-muted); margin:calc(-1 * var(--space-2)) 0 var(--space-4); line-height:1.6; }
    .compare--up { color:var(--danger); }
    .compare--down { color:var(--success); }
    .compare svg { flex-shrink:0; }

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

    /* AI assistant */
    .ai { margin-bottom:var(--space-4); }
    .ai__head { display:flex; align-items:center; justify-content:space-between; gap:var(--space-3); }
    .ai__title { display:inline-flex; align-items:center; gap:6px; font-size:14px; font-weight:600; color:var(--accent); }
    .ai__gen { border:0.5px solid var(--accent); background:var(--accent-soft); color:var(--accent); font-family:var(--font-app); font-size:12.5px; font-weight:500; padding:8px 12px; border-radius:99px; cursor:pointer; }
    .ai__gen:disabled { opacity:.55; }
    .ai__text, .ai__answer { font-size:13.5px; line-height:1.7; margin:var(--space-3) 0 0; color:var(--text); white-space:pre-wrap; }
    .ai__answer { padding:var(--space-3); background:var(--bg); border-radius:var(--radius-md); }
    .ai__err { color:var(--danger); font-size:12.5px; margin:var(--space-2) 0 0; }
    .ai__ask { display:flex; gap:var(--space-2); margin-top:var(--space-3); }
    .ai__input { flex:1; min-width:0; background:var(--bg); border:0.5px solid var(--hairline); border-radius:var(--radius-md); padding:11px 12px; font-family:var(--font-app); font-size:16px; line-height:1.7; color:var(--text); }
    .ai__send { flex-shrink:0; border:none; background:var(--accent); color:var(--accent-text); font-family:var(--font-app); font-weight:500; padding:0 16px; border-radius:var(--radius-md); cursor:pointer; }
    .ai__send:disabled { opacity:.55; }
    .sub__meta { font-size:12px; color:var(--text-muted); margin-top:3px; }
  `],
})
export class InsightsComponent implements OnInit {
  private api = inject(ApiService);
  private router = inject(Router);
  protected readonly circ = C;

  goReport(): void { this.router.navigate(['/report']); }

  protected monthDate = signal<Date>(new Date());
  protected currency = signal<Currency>('KHR');
  protected loading = signal(true);
  protected txs = signal<TransactionDto[]>([]);
  protected prevTxs = signal<TransactionDto[]>([]);

  private monthStr = computed(() => this.monthDate().toISOString().slice(0, 7));
  protected atCurrentMonth = computed(() => this.monthStr() >= new Date().toISOString().slice(0, 7));

  protected fmt = (minor: number) => formatMinor(minor, this.currency());
  protected fmtCur = (minor: number, cur: Currency) => formatMinor(minor, cur);

  // AI assistant state
  protected aiSummary = signal<string | null>(null);
  protected aiBusy = signal(false);
  protected aiError = signal<string | null>(null);
  protected question = '';
  protected answer = signal<string | null>(null);
  protected askBusy = signal(false);
  protected subscriptions = signal<SubscriptionDto[]>([]);

  private inCur = computed(() => this.txs().filter((t) => t.amount.currency === this.currency()));
  protected income = computed(() => this.sumOf('Income'));
  protected expense = computed(() => this.sumOf('Expense'));

  // Month-over-month expense comparison (no AI — same-currency previous month).
  private prevExpense = computed(() =>
    this.prevTxs()
      .filter((t) => t.type === 'Expense' && t.amount.currency === this.currency())
      .reduce((s, t) => s + t.amount.amountMinor, 0));
  protected expenseDeltaPct = computed<number | null>(() => {
    const prev = this.prevExpense();
    if (prev <= 0) return null;
    return Math.round(((this.expense() - prev) / prev) * 100);
  });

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

  ngOnInit(): void {
    this.load();
    this.api.listSubscriptions().subscribe({
      next: (s) => this.subscriptions.set(s),
      error: () => { /* non-fatal */ },
    });
  }

  genSummary(): void {
    if (this.aiBusy()) return;
    this.aiBusy.set(true);
    this.aiError.set(null);
    this.api.aiSummary().subscribe({
      next: (r) => {
        this.aiBusy.set(false);
        if (!r.aiEnabled) { this.aiError.set('AI មិនទាន់បានកំណត់ (OpenAI key)។'); return; }
        this.aiSummary.set(r.summary || 'គ្មានទិន្នន័យគ្រប់គ្រាន់ដើម្បីវិភាគ។');
      },
      error: () => { this.aiBusy.set(false); this.aiError.set('វិភាគមិនបាន។ សូមព្យាយាមម្ដងទៀត។'); },
    });
  }

  ask(): void {
    const q = this.question.trim();
    if (!q || this.askBusy()) return;
    this.askBusy.set(true);
    this.aiError.set(null);
    this.api.askAi(q).subscribe({
      next: (r) => {
        this.askBusy.set(false);
        if (!r.aiEnabled) { this.aiError.set('AI មិនទាន់បានកំណត់ (OpenAI key)។'); return; }
        this.answer.set(r.answer || 'ខ្ញុំមិនអាចឆ្លើយសំណួរនេះពីទិន្នន័យដែលមានទេ។');
      },
      error: () => { this.askBusy.set(false); this.aiError.set('សួរ AI មិនបាន។ សូមព្យាយាមម្ដងទៀត។'); },
    });
  }

  private load(): void {
    this.loading.set(true);
    const prevD = new Date(this.monthDate());
    prevD.setMonth(prevD.getMonth() - 1);
    const prev = prevD.toISOString().slice(0, 7);
    forkJoin([this.api.listTransactions(this.monthStr()), this.api.listTransactions(prev)]).subscribe({
      next: ([cur, p]) => {
        this.txs.set(cur);
        this.prevTxs.set(p);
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
    this.load();
  }
}
