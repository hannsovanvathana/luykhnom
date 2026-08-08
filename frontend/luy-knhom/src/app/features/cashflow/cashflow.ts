import { Component, OnInit, inject, signal, ChangeDetectionStrategy } from '@angular/core';
import { Router } from '@angular/router';
import { DecimalPipe } from '@angular/common';
import { ApiService } from '../../core/api.service';
import { CashFlowProjectionDto } from '../../core/models';
import { formatMoney } from '../../core/money';

@Component({
  selector: 'app-cashflow',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DecimalPipe],
  template: `
    <div class="app-bar">
      <button class="icon-btn" type="button" (click)="back()" aria-label="ត្រលប់ក្រោយ">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" width="20" height="20"><line x1="19" y1="12" x2="5" y2="12"/><polyline points="12 19 5 12 12 5"/></svg>
      </button>
      <span class="app-bar__title">Cash Flow (ទាយទុកចំណាយ)</span>
    </div>

    @if (loading()) {
      <div class="loading-state">កំពុងទាញយកទិន្នន័យ...</div>
    } @else if (data(); as d) {
      <div class="hero">
        <div class="hero__label">លុយដែលអាចចាយបាន (Safe to Spend)</div>
        <div class="hero__amount" [class.negative]="d.safeToSpendKhr < 0">
          {{ d.safeToSpendKhr | number:'1.0-0' }}៛
        </div>
        <div class="hero__sub">សល់ពីការដកវិក្កយបត្របន្ទាប់</div>
        <div class="hero__rate">បម្លែងតាម 1 USD = {{ d.usdToKhrRate | number:'1.0-2' }} KHR</div>
      </div>

      <div class="stats-row">
        <div class="stat-box">
          <div class="stat-box__label">សមតុល្យសរុប</div>
          <div class="stat-box__val">{{ d.totalBalanceKhr | number:'1.0-0' }}៛</div>
        </div>
        <div class="stat-box">
          <div class="stat-box__label">ចំណាយបន្ទាប់</div>
          <div class="stat-box__val" style="color: var(--danger);">{{ d.totalUpcomingBillsKhr | number:'1.0-0' }}៛</div>
        </div>
      </div>

      <div class="section-title">
        វិក្កយបត្រប្រចាំខែបន្ទាប់ (Upcoming Bills)
        <span class="badge">{{ d.upcomingBills.length }}</span>
      </div>

      @if (d.upcomingBills.length === 0) {
        <div class="empty-state">
          មិនមានវិក្កយបត្រដែលរំពឹងទុកនោះទេ។
        </div>
      } @else {
        <div class="bills-list">
          @for (b of d.upcomingBills; track b.name) {
            <div class="bill-card">
              <div class="bill-card__main">
                <div class="bill-card__name">{{ b.name }}</div>
                <div class="bill-card__time">បង់ចុងក្រោយ: {{ b.daysSinceLastPaid }} ថ្ងៃមុន</div>
              </div>
              <div class="bill-card__amount">
                {{ formatMoney({ amountMinor: b.amountMinor, currency: b.currency }) }}
              </div>
            </div>
          }
        </div>
      }
    }
  `,
  styles: [`
    /* Standard page frame: 16px all round (80px bottom for the tab bar), centered on wide screens.
       Content blocks below use vertical-only margins since :host now provides the side inset. */
    :host { display:block; padding: var(--space-4) var(--space-4) 80px; width:100%; max-width:600px; margin:0 auto; }
    .loading-state { text-align:center; padding:var(--space-6); color:var(--text-muted); font-size:15px; }
    .hero {
      margin: 0 0 var(--space-4); padding: var(--space-6) var(--space-4);
      background: var(--accent);
      border-radius: var(--radius-lg); text-align: center; color: var(--accent-text);
      box-shadow: var(--shadow-sm);
    }
    .hero__label { font-size: 14px; opacity: 0.9; margin-bottom: var(--space-2); font-weight: 500; }
    .hero__amount { font-size: 36px; font-weight: 700; font-family: var(--font-app); letter-spacing: 0; }
    .hero__amount.negative { color: #ffcccc; }
    .hero__sub { font-size: 13px; opacity: 0.8; margin-top: var(--space-2); }
    .hero__rate { font-size:11px; opacity:.72; margin-top:4px; font-variant-numeric:tabular-nums; }

    .stats-row {
      display: flex; gap: var(--space-3); margin: 0 0 var(--space-6);
    }
    .stat-box {
      flex: 1; background: var(--surface); padding: var(--space-3); border-radius: var(--radius-md);
      border: 1px solid var(--hairline); text-align: center;
    }
    .stat-box__label { font-size: 13px; color: var(--text-muted); margin-bottom: 4px; }
    .stat-box__val { font-size: 16px; font-weight: 600; font-family: var(--font-app); }

    .section-title {
      font-size: 16px; font-weight: 600; margin: 0 0 var(--space-3);
      display: flex; align-items: center; justify-content: space-between;
    }
    .badge {
      background: var(--accent-soft); color: var(--accent); padding: 2px 8px;
      border-radius: 12px; font-size: 12px; font-weight: 600;
    }

    .empty-state {
      padding: var(--space-6) 0;
      text-align: center; color: var(--text-muted); font-size: 14.5px;
      background: var(--surface); border-radius: var(--radius-md); border: 1px dashed var(--hairline);
    }

    .bills-list {
      display: flex; flex-direction: column; gap: var(--space-2);
    }
    .bill-card {
      display: flex; justify-content: space-between; align-items: center;
      background: var(--surface); padding: var(--space-3) var(--space-4);
      border-radius: var(--radius-md); border: 1px solid var(--hairline);
    }
    .bill-card__name { font-size: 15px; font-weight: 500; margin-bottom: 2px; }
    .bill-card__time { font-size: 12px; color: var(--text-muted); }
    .bill-card__amount { font-size: 16px; font-weight: 600; font-family: var(--font-app); color: var(--danger); }
  `]
})
export class CashflowComponent implements OnInit {
  private api = inject(ApiService);
  private router = inject(Router);

  protected loading = signal(true);
  protected data = signal<CashFlowProjectionDto | null>(null);
  protected formatMoney = formatMoney;

  ngOnInit() {
    this.api.getCashFlowProjection().subscribe({
      next: (d) => {
        this.data.set(d);
        this.loading.set(false);
      },
      error: () => this.loading.set(false)
    });
  }

  back() {
    this.router.navigateByUrl('/');
  }
}
