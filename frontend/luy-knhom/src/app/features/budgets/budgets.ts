import { Component, inject, OnInit, signal, computed, ChangeDetectionStrategy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { Router } from '@angular/router';
import { environment } from '../../../environments/environment';
import { FormsModule } from '@angular/forms';
import { Currency } from '../../core/models';
import { formatMinor, toMinor } from '../../core/money';

interface Category {
  id: number;
  nameKh: string;
  nameEn: string;
  type: string;
}

interface Budget {
  id?: number;
  categoryId: number;
  categoryName: string;
  amountMinor: number;
  spentAmountMinor: number;
  currency: string;
}

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'app-budgets',
  standalone: true,
  imports: [CommonModule, FormsModule],
  template: `
    <header class="app-bar">
      <button class="icon-btn" type="button" (click)="router.navigate(['/home'])" aria-label="ត្រលប់ក្រោយ">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" width="20" height="20"><polyline points="15 18 9 12 15 6"/></svg>
      </button>
      <h1 class="app-bar__title">កំណត់កញ្ចប់លុយ</h1>
      <div class="app-bar__spacer"></div>
    </header>

    <!-- New Budget Form -->
    <div class="card card--pad form-card">
      <h2 class="card-title">បន្ថែម / កែប្រែ</h2>
      <div class="form-group">
        <label>ប្រភេទចំណាយ</label>
        <select [(ngModel)]="newBudgetCateId" class="field">
          <option value="0">-- ជ្រើសរើស --</option>
          @for (c of categories(); track c.id) {
            <option [value]="c.id">{{ c.nameKh }}</option>
          }
        </select>
      </div>

      <div class="form-group">
        <label>ចំនួនទឹកប្រាក់</label>
        <div class="amount-row">
          <input type="number" [(ngModel)]="newBudgetAmount" class="field" [step]="newBudgetCurrency === 'USD' ? 0.01 : 1" min="0" inputmode="decimal" placeholder="0" />
          <div class="seg currency-seg" aria-label="Budget currency">
            <button class="seg__b" [class.seg__b--on]="newBudgetCurrency === 'KHR'" (click)="newBudgetCurrency = 'KHR'">KHR</button>
            <button class="seg__b" [class.seg__b--on]="newBudgetCurrency === 'USD'" (click)="newBudgetCurrency = 'USD'">USD</button>
          </div>
        </div>
      </div>

      <button class="btn btn--primary" (click)="saveBudget()" [disabled]="saving()">រក្សាទុក</button>
      @if (errorMessage()) { <p class="form-error" role="alert">{{ errorMessage() }}</p> }
    </div>

    <h2 class="list-title">កញ្ចប់ខែនេះ</h2>
    @if (loading()) {
      <p class="loading">កំពុងទាញទិន្នន័យ...</p>
    } @else if (budgets().length === 0) {
      <p class="empty">មិនទាន់មានកញ្ចប់លុយទេ</p>
    } @else {
      <div class="budget-list">
        @for (b of budgets(); track b.categoryId) {
          <div class="budget-card">
            <div class="bc-head">
              <span class="bc-name">{{ b.categoryName }}</span>
              <span class="bc-amounts money">
                <span class="bc-spent">{{ fmt(b.spentAmountMinor, b.currency) }}</span> / <span class="bc-total">{{ fmt(b.amountMinor, b.currency) }}</span>
              </span>
            </div>
            <div class="progress-bar">
              <div class="progress-fill"
                   [style.width.%]="getPercent(b)"
                   [class.danger]="getPercent(b) > 90"
                   [class.warning]="getPercent(b) > 70 && getPercent(b) <= 90">
              </div>
            </div>
            <div class="bc-footer">
              @if (b.amountMinor > b.spentAmountMinor) {
                <span>សល់ {{ fmt(b.amountMinor - b.spentAmountMinor, b.currency) }}</span>
              } @else {
                <span class="overspent">ចាយលើស {{ fmt(b.spentAmountMinor - b.amountMinor, b.currency) }}!</span>
              }
            </div>
          </div>
        }
      </div>
    }
  `,
  styles: [`
    :host { display: block; padding: var(--space-4); max-width: 600px; margin: 0 auto; width: 100%; }

    .form-card { margin-bottom: var(--space-5); }
    .card-title { font-size: 15px; font-weight: 600; margin-bottom: var(--space-4); color: var(--text); }
    .list-title { font-size: 16px; font-weight: 600; margin-bottom: var(--space-3); color: var(--text); }

    .form-group { margin-bottom: var(--space-4); }
    .form-group label { display: block; font-size: 13px; color: var(--text-muted); margin-bottom: 6px; }
    /* select needs an explicit height to match .field inputs */
    select.field { min-height: 48px; }
    .form-card .btn { margin-top: var(--space-2); }
    .amount-row { display:grid; grid-template-columns:minmax(0,1fr) auto; gap:var(--space-2); align-items:center; }
    .currency-seg { margin:0; min-width:116px; }
    .form-error { color:var(--danger); font-size:12.5px; margin-top:var(--space-2); }

    .budget-list { display: flex; flex-direction: column; gap: var(--space-3); }
    .budget-card { background: var(--surface); padding: var(--space-4); border-radius: var(--radius-md); border: 0.5px solid var(--hairline); }
    .bc-head { display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px; }
    .bc-name { font-weight: 600; font-size: 15px; }
    .bc-amounts { font-size: 13px; font-variant-numeric: tabular-nums; }
    .bc-spent { color: var(--text); font-weight: 500; }
    .bc-total { color: var(--text-muted); }
    
    .progress-bar { height: 6px; background: var(--bg); border-radius: 3px; overflow: hidden; margin-bottom: 8px; }
    .progress-fill { height: 100%; background: var(--success); border-radius: 3px; transition: width 0.3s ease; }
    .progress-fill.warning { background: var(--warning); }
    .progress-fill.danger { background: var(--danger); }
    
    .bc-footer { font-size: 12px; color: var(--text-muted); display: flex; justify-content: flex-end; }
    .overspent { color: var(--danger); font-weight: 500; }
    
    .loading, .empty { text-align: center; color: var(--text-muted); padding: var(--space-5) 0; font-size: 14px; }
  `]
})
export class BudgetsComponent implements OnInit {
  http = inject(HttpClient);
  router = inject(Router);

  categories = signal<Category[]>([]);
  budgets = signal<Budget[]>([]);
  loading = signal(true);
  saving = signal(false);
  errorMessage = signal('');

  newBudgetCateId = '0';
  newBudgetAmount = '';
  newBudgetCurrency: Currency = 'KHR';

  ngOnInit() {
    this.loadData();
  }

  loadData() {
    this.loading.set(true);
    
    // Load expense categories
    this.http.get<Category[]>(`${environment.apiBase}/categories`).subscribe({
      next: (cats) => { this.categories.set(cats.filter(c => c.type === 'Expense')); },
      error: () => { /* non-fatal — categories stay empty rather than crashing the app */ },
    });

    // Load budgets for current month
    const now = new Date();
    const monthStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;

    this.http.get<Budget[]>(`${environment.apiBase}/budgets?month=${monthStr}`).subscribe({
      next: (data) => {
        this.budgets.set(data);
        this.loading.set(false);
      },
      error: () => this.loading.set(false)
    });
  }

  saveBudget() {
    this.errorMessage.set('');
    const amount = Number(this.newBudgetAmount);
    if (this.newBudgetCateId === '0') { this.errorMessage.set('សូមជ្រើសរើសប្រភេទចំណាយ'); return; }
    if (!Number.isFinite(amount) || amount <= 0) { this.errorMessage.set('សូមបញ្ចូលចំនួនទឹកប្រាក់ត្រឹមត្រូវ'); return; }
    
    this.saving.set(true);
    const now = new Date();
    const monthStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;

    const payload = {
      categoryId: parseInt(this.newBudgetCateId, 10),
      amountMinor: toMinor(amount, this.newBudgetCurrency),
      currency: this.newBudgetCurrency,
      month: monthStr
    };

    this.http.post(`${environment.apiBase}/budgets`, payload).subscribe({
      next: () => {
        this.newBudgetCateId = '0';
        this.newBudgetAmount = '';
        this.saving.set(false);
        this.loadData();
      },
      error: (err) => {
        this.saving.set(false);
        this.errorMessage.set(err?.error?.error || 'មិនអាចរក្សាទុកកញ្ចប់លុយបាន');
      }
    });
  }

  fmt(minor: number, currency: string) {
    return formatMinor(minor, currency === 'USD' ? 'USD' : 'KHR');
  }

  getPercent(b: Budget) {
    if (b.amountMinor === 0) return 0;
    const p = (b.spentAmountMinor / b.amountMinor) * 100;
    return Math.min(p, 100);
  }
}
