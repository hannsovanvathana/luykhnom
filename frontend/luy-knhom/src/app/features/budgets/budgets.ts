import { Component, inject, OnInit, signal, computed, ChangeDetectionStrategy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { Router } from '@angular/router';
import { environment } from '../../../environments/environment';
import { FormsModule } from '@angular/forms';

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
    <div class="page">
      <header class="header">
        <button class="back-btn" (click)="router.navigate(['/home'])">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="24" height="24"><polyline points="15 18 9 12 15 6"/></svg>
        </button>
        <h1>កំណត់កញ្ចប់លុយ</h1>
        <div style="width:24px"></div>
      </header>

      <div class="content">
        <!-- New Budget Form -->
        <div class="card form-card">
          <h2 class="card-title">បន្ថែម / កែប្រែ</h2>
          <div class="form-group">
            <label>ប្រភេទចំណាយ</label>
            <select [(ngModel)]="newBudgetCateId" class="input">
              <option value="0">-- ជ្រើសរើស --</option>
              @for (c of categories(); track c.id) {
                <option [value]="c.id">{{ c.nameKh }}</option>
              }
            </select>
          </div>
          
          <div class="form-group">
            <label>ចំនួនទឹកប្រាក់ (រៀល)</label>
            <input type="number" [(ngModel)]="newBudgetAmount" class="input" placeholder="ឧ. 50000" />
          </div>

          <button class="btn" (click)="saveBudget()" [disabled]="saving()">រក្សាទុក</button>
        </div>

        <h2 class="section-title">កញ្ចប់ខែនេះ</h2>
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
                  <span class="bc-amounts">
                    <span class="bc-spent">{{ fmt(b.spentAmountMinor) }}</span> / <span class="bc-total">{{ fmt(b.amountMinor) }}</span>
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
                    <span>សល់ {{ fmt(b.amountMinor - b.spentAmountMinor) }}</span>
                  } @else {
                    <span class="overspent">ចាយលើស {{ fmt(b.spentAmountMinor - b.amountMinor) }}!</span>
                  }
                </div>
              </div>
            }
          </div>
        }
      </div>
    </div>
  `,
  styles: [`
    .page { display: flex; flex-direction: column; min-height: var(--app-height); background: var(--bg); }
    .header { display: flex; align-items: center; justify-content: space-between; padding: var(--space-4); background: var(--surface); position: sticky; top: 0; z-index: 10; border-bottom: 0.5px solid var(--hairline); }
    .header h1 { font-size: 17px; font-weight: 600; margin: 0; }
    .back-btn { background: none; border: none; color: var(--accent); padding: 0; cursor: pointer; display: flex; }
    .content { padding: var(--space-4); }
    
    .card { background: var(--surface); border: 0.5px solid var(--hairline); border-radius: var(--radius-lg); padding: var(--space-4); margin-bottom: var(--space-5); }
    .card-title { font-size: 15px; font-weight: 600; margin-bottom: var(--space-4); color: var(--text); }
    .section-title { font-size: 16px; font-weight: 600; margin-bottom: var(--space-3); color: var(--text); }
    
    .form-group { margin-bottom: var(--space-4); }
    .form-group label { display: block; font-size: 13px; color: var(--text-muted); margin-bottom: 6px; }
    .input { width: 100%; padding: 12px; border-radius: var(--radius-md); border: 0.5px solid var(--hairline); background: var(--bg); font-family: inherit; font-size: 16px; line-height: 1.7; color: var(--text); }
    .btn { width: 100%; padding: 14px; background: var(--accent); color: var(--accent-text); border: none; border-radius: var(--radius-md); font-size: 15px; font-weight: 600; cursor: pointer; }
    .btn:active { transform: scale(0.99); }
    .btn:disabled { opacity: 0.6; }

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

  newBudgetCateId = '0';
  newBudgetAmount = '';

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
    const monthStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`;

    this.http.get<Budget[]>(`${environment.apiBase}/budgets?month=${monthStr}`).subscribe({
      next: (data) => {
        this.budgets.set(data);
        this.loading.set(false);
      },
      error: () => this.loading.set(false)
    });
  }

  saveBudget() {
    if (this.newBudgetCateId === '0' || !this.newBudgetAmount) return;
    
    this.saving.set(true);
    const now = new Date();
    const monthStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`;

    const payload = {
      categoryId: parseInt(this.newBudgetCateId, 10),
      amountMinor: parseInt(this.newBudgetAmount, 10),
      currency: 'KHR',
      month: monthStr
    };

    this.http.post(`${environment.apiBase}/budgets`, payload).subscribe({
      next: () => {
        this.newBudgetCateId = '0';
        this.newBudgetAmount = '';
        this.saving.set(false);
        this.loadData();
      },
      error: () => this.saving.set(false)
    });
  }

  fmt(minor: number) {
    return minor.toLocaleString('en-US') + '៛';
  }

  getPercent(b: Budget) {
    if (b.amountMinor === 0) return 0;
    const p = (b.spentAmountMinor / b.amountMinor) * 100;
    return Math.min(p, 100);
  }
}
