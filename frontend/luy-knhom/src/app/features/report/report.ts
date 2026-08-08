import { Component, OnInit, inject, signal, computed, ChangeDetectionStrategy } from '@angular/core';
import { DatePipe, Location } from '@angular/common';
import { Router } from '@angular/router';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';
import { ApiService } from '../../core/api.service';
import { BalanceSheetDto, ProfitAndLossDto, TrendsDto, FinancialReportDto, TxType, Currency } from '../../core/models';
import { formatMoney, formatMinor } from '../../core/money';
import { categoryIconSvg } from '../../core/category-icon';
import { PrefsService } from '../../core/prefs.service';

@Component({
  selector: 'app-reports',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [`
    :host { display:block; padding:var(--space-4); max-width:600px; margin:0 auto; width:100%; }

    /* Header */
    .dh { display:flex; align-items:center; gap:var(--space-3); margin-bottom:var(--space-4); }
    .dh__t { font-size:22px; font-weight:600; letter-spacing:0; flex:1; min-width:0; }

    /* Segment control */
    .seg { display:flex; background:var(--bg); border:0.5px solid var(--hairline); border-radius:8px; padding:4px; margin-bottom:var(--space-5); gap:4px; }
    .seg__b {
      flex:1; border:none; background:transparent; color:var(--text-muted); padding:10px;
      border-radius:6px; font-weight:500; cursor:pointer; font-family:var(--font-app);
      font-size:14px; transition:background 0.15s, color 0.15s;
    }
    .seg__b--on { background:var(--surface); color:var(--accent); }
    .currency-seg { display:flex; gap:6px; margin:-8px 0 var(--space-4); }
    .currency-seg__b { flex:1; min-height:40px; border:0.5px solid var(--hairline); border-radius:var(--radius-md); background:var(--surface); color:var(--text-muted); font:600 13px var(--font-app); cursor:pointer; }
    .currency-seg__b--on { color:var(--accent); border-color:var(--accent); background:var(--accent-soft); }

    /* Dashboard */
    .dash { display:flex; flex-direction:column; gap:var(--space-5); }
    .dash__grid {
      display:grid; grid-template-columns:1fr 1fr; gap:var(--space-3);
    }
    .dash__card {
      background:var(--surface); border:0.5px solid var(--hairline); border-radius:var(--radius-lg);
      padding:var(--space-4); display:flex; flex-direction:column; align-items:center; justify-content:center;
      text-align:center;
    }
    .dash__card:nth-child(3) { grid-column: 1 / -1; padding:var(--space-5) var(--space-4); }
    .dash__card--income { border-top:3px solid var(--success); }
    .dash__card--expense { border-top:3px solid var(--danger); }
    .dash__card--net { border-top:3px solid var(--accent); }
    .dash__lbl { font-size:13px; color:var(--text-muted); margin-bottom:4px; font-weight:500; }
    .dash__val { font-size:20px; font-weight:600; font-variant-numeric:tabular-nums; letter-spacing:0; }
    .dash__card:nth-child(3) .dash__val { font-size:28px; }

    /* Sub header */
    .sub-hdr { font-size:16px; font-weight:600; margin:0 0 var(--space-3); color:var(--text); }

    /* Lists */
    .list { background:var(--surface); border:0.5px solid var(--hairline); border-radius:var(--radius-lg); overflow:hidden; margin-bottom:var(--space-4); }
    .row {
      display:flex; align-items:center; gap:var(--space-3); padding:13px var(--space-4);
      width:100%; border:none; border-bottom:0.5px solid var(--hairline); background:transparent;
      text-align:left; font-family:var(--font-app);
    }
    .row:last-child { border-bottom:none; }
    .row__icon {
      width:40px; height:40px; border-radius:12px; flex-shrink:0; background:var(--bg);
      display:inline-flex; align-items:center; justify-content:center; font-size:18px; color:var(--text-muted);
    }
    .row__icon svg { width:20px; height:20px; display:block; }
    .row__icon--income { background:var(--success-soft); color:var(--success); }
    .row__icon--expense { background:var(--danger-soft); color:var(--danger); }
    .row__main { flex:1; min-width:0; display:flex; flex-direction:column; justify-content:center; gap:2px; }
    .row__t { font-weight:500; font-size:14px; line-height:1.4; color:var(--text); }
    .row__s { font-size:13px; color:var(--text-muted); white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
    .row__right { font-weight:600; font-size:15px; font-variant-numeric:tabular-nums; }
    .tx-success { color:var(--success); }
    .tx-danger { color:var(--danger); }

    /* Combined net worth banner */
    .combined {
      background:var(--surface); border:0.5px solid var(--hairline); border-radius:var(--radius-lg);
      padding:var(--space-5); text-align:center;
    }
    .combined__lbl { font-size:13px; color:var(--text-muted); font-weight:500; }
    .combined__val { font-size:30px; font-weight:600; letter-spacing:0; margin-top:4px; text-align:center; color:var(--text); }
    .combined__note { font-size:12px; color:var(--text-muted); margin-top:6px; line-height:1.6; }

    /* Trend chart card */
    .chart-card {
      background:var(--surface); border:0.5px solid var(--hairline); border-radius:var(--radius-lg);
      padding:var(--space-5) var(--space-4) var(--space-4);
    }
    .chart-card__head { display:flex; align-items:center; justify-content:space-between; margin-bottom:var(--space-4); gap:var(--space-3); }
    .chart-legend { display:flex; gap:var(--space-3); }
    .chart-legend__item { display:inline-flex; align-items:center; gap:5px; font-size:12px; color:var(--text-muted); }
    .dot { width:9px; height:9px; border-radius:3px; display:inline-block; }
    .dot--in { background:var(--success); }
    .dot--ex { background:var(--danger); }

    .chart { display:flex; align-items:flex-end; gap:var(--space-2); height:140px; }
    .chart__col { flex:1; min-width:0; display:flex; flex-direction:column; align-items:center; gap:6px; height:100%; }
    .chart__bars { flex:1; width:100%; display:flex; align-items:flex-end; justify-content:center; gap:3px; }
    .chart__bar {
      width:42%; max-width:14px; min-height:2px; border-radius:4px 4px 0 0;
      transition:height .3s var(--ease-out);
    }
    .chart__bar--in { background:var(--success); }
    .chart__bar--ex { background:var(--danger); }
    .chart__x { font-size:11px; color:var(--text-muted); font-variant-numeric:tabular-nums; }

    .chart-totals { display:flex; gap:var(--space-4); margin-top:var(--space-4); padding-top:var(--space-4); border-top:0.5px solid var(--hairline); }
    .chart-total { flex:1; }
    .chart-total__lbl { font-size:12px; color:var(--text-muted); }
    .chart-total__val { font-size:16px; font-weight:600; font-variant-numeric:tabular-nums; margin-top:2px; }

    .empty { background:var(--surface); border:0.5px solid var(--hairline); border-radius:var(--radius-lg); padding:var(--space-6); text-align:center; color:var(--text-muted); font-size:15px; line-height:1.7; }
  `],
  template: `
    <header class="dh">
      <button class="icon-btn" type="button" (click)="back()" aria-label="back">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" width="20" height="20"><polyline points="15 18 9 12 15 6"/></svg>
      </button>
      <h1 class="dh__t">របាយការណ៍</h1>
    </header>

    <div class="seg">
      <button class="seg__b" [class.seg__b--on]="tab() === 'BS'" (click)="tab.set('BS')">ទ្រព្យសុទ្ធ (Net Worth)</button>
      <button class="seg__b" [class.seg__b--on]="tab() === 'PL'" (click)="tab.set('PL')">ចំណូលចំណាយ (P&L)</button>
      <button class="seg__b" [class.seg__b--on]="tab() === 'TR'" (click)="tab.set('TR')">និន្នាការ (Trends)</button>
    </div>

    @if (tab() !== 'TR') {
      <div class="currency-seg" role="group" aria-label="Currency">
        <button class="currency-seg__b" [class.currency-seg__b--on]="currency() === 'KHR'" (click)="setCurrency('KHR')">KHR · រៀល</button>
        <button class="currency-seg__b" [class.currency-seg__b--on]="currency() === 'USD'" (click)="setCurrency('USD')">USD · ដុល្លារ</button>
      </div>
    }

    @if (tab() === 'BS') {
      <div class="dash">
        @if (hasMultiCurrency()) {
          <div class="combined anim-in">
            <div class="combined__lbl">ទ្រព្យសម្បត្តិសុទ្ធសរុប (KHR)</div>
            <div class="combined__val money" [class.tx-danger]="(report()?.combinedNetWorthKhrMinor ?? 0) < 0">{{ combinedNetWorth() }}</div>
            <div class="combined__note">រួមបញ្ចូល USD បម្លែងតាមអត្រា ≈ {{ usdRateText() }}៛/$</div>
          </div>
        }
        <div class="dash__grid">
          <div class="dash__card dash__card--income anim-in" style="animation-delay: 0.05s">
            <div class="dash__lbl">ទ្រព្យសកម្ម (Assets)</div>
            <div class="dash__val tx-success">{{ formatMoney(bs()?.totalAssets) }}</div>
          </div>
          <div class="dash__card dash__card--expense anim-in" style="animation-delay: 0.1s">
            <div class="dash__lbl">បំណុល (Liabilities)</div>
            <div class="dash__val tx-danger">{{ formatMoney(bs()?.totalLiabilities) }}</div>
          </div>
          <div class="dash__card dash__card--net anim-in" style="animation-delay: 0.15s">
            <div class="dash__lbl">ទ្រព្យសុទ្ធ (Net Worth)</div>
            <div class="dash__val" [class.tx-danger]="(bs()?.netWorth?.amountMinor ?? 0) < 0" [class.tx-success]="(bs()?.netWorth?.amountMinor ?? 0) >= 0">
              {{ formatMoney(bs()?.netWorth) }}
            </div>
          </div>
        </div>

        @if (bs()?.assets?.length) {
          <h2 class="sub-hdr anim-in" style="animation-delay: 0.2s">ទ្រព្យសកម្ម (Assets)</h2>
          <div class="list anim-in" style="animation-delay: 0.25s">
            @for (a of bs()?.assets; track a.name) {
              <div class="row">
                <div class="row__icon row__icon--income"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12V7H5a2 2 0 010-4h14v4"/><path d="M3 5v14a2 2 0 002 2h16v-5"/><path d="M18 12a2 2 0 000 4h4v-4z"/></svg></div>
                <div class="row__main">
                  <div class="row__t">{{ a.name }}</div>
                  <div class="row__s">{{ a.type }}</div>
                </div>
                <div class="row__right tx-success">{{ formatMoney(a.amount) }}</div>
              </div>
            }
          </div>
        }

        @if (bs()?.liabilities?.length) {
          <h2 class="sub-hdr anim-in" style="animation-delay: 0.3s">បំណុល (Liabilities)</h2>
          <div class="list anim-in" style="animation-delay: 0.35s">
            @for (l of bs()?.liabilities; track l.name) {
              <div class="row">
                <div class="row__icon row__icon--expense"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M3 10l9-6 9 6"/><path d="M5 10v9M19 10v9M9 10v9M15 10v9"/><path d="M3 21h18"/></svg></div>
                <div class="row__main">
                  <div class="row__t">{{ l.name }}</div>
                  <div class="row__s">{{ l.type }}</div>
                </div>
                <div class="row__right tx-danger">{{ formatMoney(l.amount) }}</div>
              </div>
            }
          </div>
        }
      </div>
    }

    @if (tab() === 'PL') {
      <div class="dash">
        <div class="dash__grid">
          <div class="dash__card dash__card--income anim-in" style="animation-delay: 0.05s">
            <div class="dash__lbl">ចំណូល (Income)</div>
            <div class="dash__val tx-success">{{ formatMoney(pl()?.totalIncome) }}</div>
          </div>
          <div class="dash__card dash__card--expense anim-in" style="animation-delay: 0.1s">
            <div class="dash__lbl">ចំណាយ (Expense)</div>
            <div class="dash__val tx-danger">{{ formatMoney(pl()?.totalExpense) }}</div>
          </div>
          <div class="dash__card dash__card--net anim-in" style="animation-delay: 0.15s">
            <div class="dash__lbl">ចំណេញសុទ្ធ (Net Income)</div>
            <div class="dash__val" [class.tx-danger]="(pl()?.netIncome?.amountMinor ?? 0) < 0" [class.tx-success]="(pl()?.netIncome?.amountMinor ?? 0) >= 0">
              {{ formatMoney(pl()?.netIncome) }}
            </div>
          </div>
        </div>

        @if (pl()?.incomeByCategory?.length) {
          <h2 class="sub-hdr anim-in" style="animation-delay: 0.2s">ចំណូលតាមប្រភេទ (Income by Category)</h2>
          <div class="list anim-in" style="animation-delay: 0.25s">
            @for (c of pl()?.incomeByCategory; track c.categoryId) {
              <div class="row">
                <div class="row__icon row__icon--income" [innerHTML]="catIcon(c.categoryNameKh, 'Income')"></div>
                <div class="row__main">
                  <div class="row__t">{{ c.categoryNameKh }}</div>
                  <div class="row__s">{{ c.categoryNameEn }}</div>
                </div>
                <div class="row__right tx-success">{{ formatMoney(c.totalAmount) }}</div>
              </div>
            }
          </div>
        }

        @if (pl()?.expensesByCategory?.length) {
          <h2 class="sub-hdr anim-in" style="animation-delay: 0.3s">ចំណាយតាមប្រភេទ (Expense by Category)</h2>
          <div class="list anim-in" style="animation-delay: 0.35s">
            @for (c of pl()?.expensesByCategory; track c.categoryId) {
              <div class="row">
                <div class="row__icon row__icon--expense" [innerHTML]="catIcon(c.categoryNameKh, 'Expense')"></div>
                <div class="row__main">
                  <div class="row__t">{{ c.categoryNameKh }}</div>
                  <div class="row__s">{{ c.categoryNameEn }}</div>
                </div>
                <div class="row__right tx-danger">{{ formatMoney(c.totalAmount) }}</div>
              </div>
            }
          </div>
        }
      </div>
    }

    @if (tab() === 'TR') {
      <div class="dash">
        <div class="combined anim-in">
          <div class="combined__lbl">ទ្រព្យសម្បត្តិសុទ្ធសរុប (KHR)</div>
          <div class="combined__val money" [class.tx-danger]="(report()?.combinedNetWorthKhrMinor ?? 0) < 0">{{ combinedNetWorth() }}</div>
          @if (hasMultiCurrency()) {
            <div class="combined__note">រួមបញ្ចូល USD បម្លែងតាមអត្រា ≈ {{ usdRateText() }}៛/$</div>
          }
        </div>

        @if (trendCharts().length === 0) {
          <div class="empty anim-in">
            <p>មិនទាន់មានទិន្នន័យគ្រប់គ្រាន់សម្រាប់និន្នាការ</p>
          </div>
        }

        @for (ch of trendCharts(); track ch.currency) {
          <div class="chart-card anim-in">
            <div class="chart-card__head">
              <h2 class="sub-hdr" style="margin:0">និន្នាការ ៦ ខែ · {{ ch.currency }}</h2>
              <div class="chart-legend">
                <span class="chart-legend__item"><i class="dot dot--in"></i>ចំណូល</span>
                <span class="chart-legend__item"><i class="dot dot--ex"></i>ចំណាយ</span>
              </div>
            </div>
            <div class="chart" role="img" [attr.aria-label]="'និន្នាការចំណូលចំណាយ ' + ch.currency">
              @for (b of ch.bars; track b.month) {
                <div class="chart__col">
                  <div class="chart__bars">
                    <div class="chart__bar chart__bar--in" [style.height.%]="b.incomeH" [attr.title]="fmt(b.incomeMinor, ch.currency)"></div>
                    <div class="chart__bar chart__bar--ex" [style.height.%]="b.expenseH" [attr.title]="fmt(b.expenseMinor, ch.currency)"></div>
                  </div>
                  <div class="chart__x">{{ b.label }}</div>
                </div>
              }
            </div>
            <div class="chart-totals">
              <div class="chart-total">
                <div class="chart-total__lbl">ចំណូលសរុប</div>
                <div class="chart-total__val tx-success">{{ fmt(ch.totalIncome, ch.currency) }}</div>
              </div>
              <div class="chart-total">
                <div class="chart-total__lbl">ចំណាយសរុប</div>
                <div class="chart-total__val tx-danger">{{ fmt(ch.totalExpense, ch.currency) }}</div>
              </div>
            </div>
          </div>
        }
      </div>
    }
  `
})
export class ReportComponent implements OnInit {
  api = inject(ApiService);
  prefs = inject(PrefsService);
  private sanitizer = inject(DomSanitizer);
  private location = inject(Location);
  private router = inject(Router);

  /** Report is reached from both Home (net-worth card) and Insights — go back to
   * wherever the user came from rather than forcing a fixed destination. */
  back(): void {
    if (history.length > 1) this.location.back();
    else this.router.navigateByUrl('/home');
  }

  // Clean inline-SVG category icon (replaces the old broken Bootstrap <i bi-…>).
  catIcon(nameKh: string | null | undefined, type: TxType): SafeHtml {
    return this.sanitizer.bypassSecurityTrustHtml(categoryIconSvg(nameKh, type));
  }

  tab = signal<'BS' | 'PL' | 'TR'>('BS');
  currency = signal<Currency>(this.prefs.currency());
  bs = signal<BalanceSheetDto | null>(null);
  pl = signal<ProfitAndLossDto | null>(null);
  trends = signal<TrendsDto | null>(null);
  report = signal<FinancialReportDto | null>(null);

  formatMoney = formatMoney;

  /** KHR-equivalent total net worth across all currencies (USD converted at the snapshot rate). */
  combinedNetWorth = computed(() => formatMinor(this.report()?.combinedNetWorthKhrMinor ?? 0, 'KHR'));
  /** True once more than one currency is in play, so the combined figure is meaningful to explain. */
  hasMultiCurrency = computed(() => (this.report()?.currencies?.length ?? 0) > 1);
  usdRate = computed(() => this.report()?.usdToKhrRate ?? 0);
  usdRateText = computed(() => Math.round(this.usdRate()).toLocaleString('en-US'));

  /** Bar-chart view model per currency: bottom-anchored income/expense bars scaled to the series max. */
  trendCharts = computed(() => {
    const t = this.trends();
    if (!t) return [];
    return t.currencies.map((c) => {
      const max = Math.max(1, ...c.months.flatMap((m) => [m.incomeMinor, m.expenseMinor]));
      return {
        currency: c.currency,
        totalIncome: c.months.reduce((s, m) => s + m.incomeMinor, 0),
        totalExpense: c.months.reduce((s, m) => s + m.expenseMinor, 0),
        bars: c.months.map((m) => ({
          month: m.month,
          label: m.month.slice(5), // "MM"
          incomeMinor: m.incomeMinor,
          expenseMinor: m.expenseMinor,
          incomeH: Math.round((m.incomeMinor / max) * 100),
          expenseH: Math.round((m.expenseMinor / max) * 100),
        })),
      };
    });
  });

  fmt = (minor: number, cur: 'KHR' | 'USD') => formatMinor(minor, cur);

  ngOnInit() {
    this.loadData();
  }

  setCurrency(currency: Currency): void {
    if (this.currency() === currency) return;
    this.currency.set(currency);
    this.loadCurrencyReports();
  }

  loadData() {
    this.loadCurrencyReports();
    this.api.trends(6).subscribe({ next: res => this.trends.set(res), error: () => {} });
    this.api.financialReport().subscribe({ next: (r) => this.report.set(r), error: () => {} });
  }

  private loadCurrencyReports(): void {
    const cur = this.currency();
    this.api.getBalanceSheet(cur).subscribe({ next: res => this.bs.set(res), error: () => {} });
    this.api.getProfitAndLoss(cur).subscribe({ next: res => this.pl.set(res), error: () => {} });
  }
}
