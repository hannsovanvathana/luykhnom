import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { Router } from '@angular/router';
import { ApiService } from '../../core/api.service';
import { CurrencyReportDto, FinancialReportDto } from '../../core/models';
import { formatMinor } from '../../core/money';

@Component({
  selector: 'app-report',
  imports: [DatePipe],
  template: `
    <header class="app-bar">
      <button class="icon-btn" (click)="back()" aria-label="back">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" width="20" height="20"><polyline points="15 18 9 12 15 6"/></svg>
      </button>
      <span class="app-bar__title">របាយការណ៍ហិរញ្ញវត្ថុ</span>
      <span class="app-bar__spacer"></span>
    </header>

    @if (loading()) {
      <p class="muted">កំពុងផ្ទុក…</p>
    } @else if (!block()) {
      <div class="empty">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" width="40" height="40"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/><path d="M8 13h8M8 17h8"/></svg>
        <p>មិនទាន់មានទិន្នន័យ</p>
      </div>
    } @else {
      @if (report()!.currencies.length > 1) {
        <div class="seg">
          @for (c of report()!.currencies; track c.currency) {
            <button class="seg__b" [class.seg__b--on]="cur() === c.currency" (click)="cur.set(c.currency)">{{ c.currency }}</button>
          }
        </div>
      }

      @if (block(); as b) {
        <!-- Net worth statement -->
        <section class="card card--pad networth">
          <div class="nw__label">ទ្រព្យសម្បត្តិសុទ្ធ</div>
          <div class="nw__value money" [class.money--expense]="b.netWorthMinor < 0">{{ fmt(b.netWorthMinor) }}</div>
          <div class="nw__rows">
            <div class="nw__row">
              <span class="nw__k">សាច់ប្រាក់ក្នុងដៃ</span>
              <span class="money nw__v">{{ fmt(b.cashMinor) }}</span>
            </div>
            <div class="nw__row">
              <span class="nw__k">+ គេជំពាក់ខ្ញុំ (ត្រូវទារ)</span>
              <span class="money nw__v money--income">{{ fmt(b.receivableMinor) }}</span>
            </div>
            <div class="nw__row">
              <span class="nw__k">− ខ្ញុំជំពាក់គេ (ត្រូវសង)</span>
              <span class="money nw__v money--expense">{{ fmt(b.payableMinor) }}</span>
            </div>
          </div>
        </section>

        <!-- KPIs -->
        <div class="kpis">
          <div class="kpi">
            <div class="kpi__v">{{ collectionRate(b) }}</div>
            <div class="kpi__k">អត្រាប្រមូលបាន</div>
          </div>
          <div class="kpi">
            <div class="kpi__v" [class.kpi__v--bad]="overdueRate(b) !== '—' && b.overdueReceivableMinor > 0">{{ overdueRate(b) }}</div>
            <div class="kpi__k">បំណុលហួសកំណត់</div>
          </div>
        </div>

        <!-- This month P&L -->
        <h2 class="section-title">លទ្ធផលប្រតិបត្តិការ ខែនេះ</h2>
        <section class="card pnl">
          <div class="pnl__col">
            <div class="pnl__k">ចំណូល</div>
            <div class="money money--income pnl__v">{{ fmt(b.monthIncomeMinor) }}</div>
          </div>
          <div class="pnl__col">
            <div class="pnl__k">ចំណាយ</div>
            <div class="money money--expense pnl__v">{{ fmt(b.monthExpenseMinor) }}</div>
          </div>
          <div class="pnl__col">
            <div class="pnl__k">សុទ្ធ</div>
            <div class="money pnl__v" [class.money--income]="b.monthNetMinor >= 0" [class.money--expense]="b.monthNetMinor < 0">{{ fmt(b.monthNetMinor) }}</div>
          </div>
        </section>

        <!-- AR aging -->
        @if (b.receivableMinor > 0) {
          <h2 class="section-title">អាយុបំណុលត្រូវទារ (AR Aging)</h2>
          <section class="card aging">
            @for (r of agingRows(b.receivableAging); track r.label) {
              <div class="aging__row hairline-b">
                <span class="aging__k">{{ r.label }}</span>
                <span class="money aging__v" [class.aging__v--late]="r.late && r.minor > 0">{{ fmt(r.minor) }}</span>
              </div>
            }
          </section>
        }

        <!-- AP aging -->
        @if (b.payableMinor > 0) {
          <h2 class="section-title">អាយុបំណុលត្រូវសង (AP Aging)</h2>
          <section class="card aging">
            @for (r of agingRows(b.payableAging); track r.label) {
              <div class="aging__row hairline-b">
                <span class="aging__k">{{ r.label }}</span>
                <span class="money aging__v" [class.aging__v--late]="r.late && r.minor > 0">{{ fmt(r.minor) }}</span>
              </div>
            }
          </section>
        }

        <div class="method">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" width="14" height="14"><circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/></svg>
          <span>ទ្រព្យសម្បត្តិសុទ្ធ = សាច់ប្រាក់ (ចំណូល − ចំណាយ) + គេជំពាក់ខ្ញុំ − ខ្ញុំជំពាក់គេ។ គិតដោយឡែកតាមរូបិយប័ណ្ណ (មិនបម្លែងរូបិយប័ណ្ណ)។</span>
        </div>
        <p class="generated">ធ្វើបច្ចុប្បន្នភាព៖ {{ report()!.generatedAt | date:'d MMM y, HH:mm' }}</p>
      }
    }
  `,
  styles: [`
    :host { display:block; padding:var(--space-4); }
    .muted { color:var(--text-muted); font-size:14px; padding:var(--space-4) 0; text-align:center; }
    .empty { display:flex; flex-direction:column; align-items:center; gap:var(--space-3); padding:var(--space-6); color:var(--text-muted); text-align:center; }

    .seg { display:flex; background:var(--surface); border:0.5px solid var(--hairline); border-radius:var(--radius-md); padding:4px; margin-bottom:var(--space-4); gap:4px; }
    .seg__b { flex:1; border:none; background:transparent; color:var(--text-muted); padding:9px; border-radius:9px; font-weight:500; font-size:13px; font-family:var(--font-app); cursor:pointer; }
    .seg__b--on { background:var(--accent-soft); color:var(--accent); }

    .networth { text-align:center; margin-bottom:var(--space-4); }
    .nw__label { font-size:13px; color:var(--text-muted); }
    .nw__value { font-size:30px; font-weight:600; text-align:center; margin:var(--space-1) 0 var(--space-4); font-variant-numeric:tabular-nums; }
    .nw__rows { display:flex; flex-direction:column; gap:var(--space-2); text-align:left; }
    .nw__row { display:flex; justify-content:space-between; align-items:center; font-size:14px; }
    .nw__k { color:var(--text-muted); }
    .nw__v { font-weight:500; }

    .section-title { font-size:14px; font-weight:600; margin:0 0 var(--space-2); color:var(--text); }

    .pnl { display:flex; padding:var(--space-4); margin-bottom:var(--space-4); }
    .pnl__col { flex:1; text-align:center; }
    .pnl__k { font-size:12px; color:var(--text-muted); margin-bottom:4px; }
    .pnl__v { font-size:15px; font-weight:600; text-align:center; }

    .aging { padding:0 var(--space-4); margin-bottom:var(--space-4); }
    .aging__row { display:flex; justify-content:space-between; align-items:center; padding:12px 0; }
    .aging__row:last-child { border-bottom:none; }
    .aging__k { font-size:13.5px; color:var(--text); }
    .aging__v { font-size:13.5px; font-weight:500; }
    .aging__v--late { color:var(--danger); }

    .generated { text-align:center; font-size:11.5px; color:var(--text-tertiary); margin-top:var(--space-2); }

    .kpis { display:flex; gap:var(--space-3); margin-bottom:var(--space-4); }
    .kpi { flex:1; background:var(--surface); border:0.5px solid var(--hairline); border-radius:var(--radius-md); padding:var(--space-3) var(--space-4); text-align:center; }
    .kpi__v { font-size:20px; font-weight:600; font-variant-numeric:tabular-nums; color:var(--success); }
    .kpi__v--bad { color:var(--danger); }
    .kpi__k { font-size:11.5px; color:var(--text-muted); margin-top:2px; }

    .method { display:flex; align-items:flex-start; gap:6px; font-size:11.5px; line-height:1.7; color:var(--text-muted); background:var(--surface); border:0.5px solid var(--hairline); border-radius:var(--radius-md); padding:var(--space-3); margin-top:var(--space-2); }
    .method svg { flex-shrink:0; margin-top:2px; color:var(--text-tertiary); }
  `],
})
export class ReportComponent implements OnInit {
  private api = inject(ApiService);
  private router = inject(Router);

  protected loading = signal(true);
  protected report = signal<FinancialReportDto | null>(null);
  protected cur = signal<string>('KHR');

  protected block = computed<CurrencyReportDto | undefined>(() => {
    const r = this.report();
    if (!r || r.currencies.length === 0) return undefined;
    return r.currencies.find((c) => c.currency === this.cur()) ?? r.currencies[0];
  });

  protected fmt = (minor: number) => formatMinor(minor, (this.block()?.currency ?? 'KHR') as 'KHR' | 'USD');

  ngOnInit(): void {
    this.api.financialReport().subscribe({
      next: (r) => {
        this.report.set(r);
        if (r.currencies.length > 0) this.cur.set(r.currencies[0].currency);
        this.loading.set(false);
      },
      error: () => this.loading.set(false),
    });
  }

  protected agingRows(a: { currentMinor: number; days1to30Minor: number; days31to60Minor: number; days61to90Minor: number; days90PlusMinor: number }) {
    return [
      { label: 'មិនទាន់ដល់កំណត់', minor: a.currentMinor, late: false },
      { label: 'ហួស ១–៣០ ថ្ងៃ', minor: a.days1to30Minor, late: true },
      { label: 'ហួស ៣១–៦០ ថ្ងៃ', minor: a.days31to60Minor, late: true },
      { label: 'ហួស ៦១–៩០ ថ្ងៃ', minor: a.days61to90Minor, late: true },
      { label: 'ហួស ៩០+ ថ្ងៃ', minor: a.days90PlusMinor, late: true },
    ];
  }

  /** Share of total receivables ever raised that has been collected. */
  protected collectionRate(b: CurrencyReportDto): string {
    const denom = b.collectedMinor + b.receivableMinor;
    if (denom <= 0) return '—';
    return Math.round((b.collectedMinor / denom) * 100) + '%';
  }

  /** Share of outstanding receivables that is past due. */
  protected overdueRate(b: CurrencyReportDto): string {
    if (b.receivableMinor <= 0) return '—';
    return Math.round((b.overdueReceivableMinor / b.receivableMinor) * 100) + '%';
  }

  back(): void {
    this.router.navigate(['/insights']);
  }
}
