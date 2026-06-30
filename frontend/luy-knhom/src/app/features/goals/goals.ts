import { Component, OnInit, inject, signal } from '@angular/core';
import { ApiService } from '../../core/api.service';
import { TelegramService } from '../../core/telegram.service';
import { Currency, GoalDto } from '../../core/models';
import { formatMinor } from '../../core/money';
import { FormsModule } from '@angular/forms';
import { DatePipe } from '@angular/common';

@Component({
  selector: 'app-goals',
  imports: [FormsModule, DatePipe],
  template: `
    <div class="app-bar">
      <span class="app-bar__title">គោលដៅសន្សំ</span>
      <button class="app-bar__action" (click)="openNew()">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="20" height="20"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
      </button>
    </div>

    @if (loading()) {
      <p class="empty">កំពុងផ្ទុក…</p>
    } @else if (goals().length === 0) {
      <div class="empty">
        <div class="empty__icon">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" width="40" height="40"><circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/></svg>
        </div>
        <p>មិនទាន់មានគោលដៅសន្សំទេ</p>
        <button class="btn btn--primary" (click)="openNew()">បង្កើតគោលដៅ</button>
      </div>
    } @else {
      <div class="list">
        @for (g of goals(); track g.id) {
          <div class="goal-card" (click)="openEdit(g)">
            <div class="goal-card__top">
              <span class="goal-card__title">{{ g.title }}</span>
              <span class="goal-card__pct">{{ getPct(g) }}%</span>
            </div>
            <div class="goal-card__bar">
              <div class="goal-card__fill" [style.width.%]="getPct(g)"></div>
            </div>
            <div class="goal-card__bot">
              <span class="goal-card__amt">{{ fmt(g.currentAmountMinor, g.currency) }} / {{ fmt(g.targetAmountMinor, g.currency) }}</span>
              @if (g.targetDate) {
                <span class="goal-card__date">ដល់ {{ g.targetDate | date:'dd MMM yyyy' }}</span>
              }
            </div>
          </div>
        }
      </div>
    }

    <!-- Modal Form -->
    @if (showForm()) {
      <div class="modal-backdrop" (click)="closeForm()"></div>
      <div class="modal">
        <h3 class="modal-title">{{ editingId() ? 'កែប្រែគោលដៅ' : 'បង្កើតគោលដៅថ្មី' }}</h3>
        
        <div class="form-group">
          <label>ឈ្មោះគោលដៅ</label>
          <input type="text" class="input" [(ngModel)]="fTitle" placeholder="ឧ. ទិញកុំព្យូទ័រ">
        </div>

        <div class="form-group">
          <label>ចំនួនទឹកប្រាក់គោលដៅ</label>
          <div class="input-with-cur">
            <input type="number" class="input" [(ngModel)]="fTarget" placeholder="0">
            <select class="input cur-select" [(ngModel)]="fCurrency" [disabled]="editingId() !== null">
              <option value="KHR">KHR</option>
              <option value="USD">USD</option>
            </select>
          </div>
        </div>

        @if (editingId()) {
          <div class="form-group">
            <label>ចំនួនសន្សំបានបច្ចុប្បន្ន</label>
            <input type="number" class="input" [(ngModel)]="fCurrent" placeholder="0">
          </div>
        }

        <div class="form-group">
          <label>ថ្ងៃកំណត់ (Optional)</label>
          <input type="date" class="input" [(ngModel)]="fDate">
        </div>

        <div class="modal-actions">
          @if (editingId()) {
            <button class="btn btn--danger" (click)="deleteGoal()">លុប</button>
            <div style="flex: 1"></div>
          }
          <button class="btn btn--secondary" (click)="closeForm()">បិទ</button>
          <button class="btn btn--primary" (click)="saveGoal()">រក្សាទុក</button>
        </div>
      </div>
    }
  `,
  styles: [`
    :host { display:block; padding:var(--space-4); max-width:600px; margin:0 auto; width:100%; }
    .list { display:flex; flex-direction:column; gap:var(--space-3); }
    .goal-card {
      background:var(--surface); border:0.5px solid var(--hairline); border-radius:var(--radius-lg);
      padding:var(--space-4); cursor:pointer;
    }
    .goal-card:active { background:var(--bg); }
    .goal-card__top { display:flex; justify-content:space-between; align-items:center; margin-bottom:var(--space-3); }
    .goal-card__title { font-size:15px; font-weight:600; }
    .goal-card__pct { font-size:14px; font-weight:700; color:var(--accent); }
    .goal-card__bar { height:8px; background:var(--bg); border-radius:99px; overflow:hidden; margin-bottom:var(--space-3); }
    .goal-card__fill { height:100%; background:var(--accent-grad); transition:width .4s ease; }
    .goal-card__bot { display:flex; justify-content:space-between; align-items:center; font-size:12.5px; color:var(--text-muted); }
    .goal-card__amt { font-weight:500; color:var(--text); }
    
    .empty { text-align:center; padding:var(--space-6) 0; color:var(--text-muted); }
    .empty__icon { display:flex; justify-content:center; color:var(--text-muted); margin-bottom:var(--space-3); }
    
    .modal-backdrop { position:fixed; top:0; left:0; width:100%; height:100%; background:rgba(0,0,0,0.5); z-index:1000; }
    .modal { position:fixed; bottom:0; left:50%; transform:translateX(-50%); width:100%; max-width:500px; background:var(--surface); border-radius:var(--radius-xl) var(--radius-xl) 0 0; padding:var(--space-5); z-index:1001; box-shadow:0 -4px 20px rgba(0,0,0,0.1); }
    .modal-title { font-size:18px; font-weight:600; margin-bottom:var(--space-4); text-align:center; }
    .form-group { margin-bottom:var(--space-3); }
    .form-group label { display:block; font-size:12.5px; color:var(--text-muted); margin-bottom:var(--space-2); }
    .input-with-cur { display:flex; gap:var(--space-2); }
    .cur-select { width:80px; flex-shrink:0; }
    .modal-actions { display:flex; gap:var(--space-3); margin-top:var(--space-5); }
    .btn--danger { background:var(--danger-soft); color:var(--danger); }
  `]
})
export class GoalsComponent implements OnInit {
  private api = inject(ApiService);
  private tg = inject(TelegramService);
  
  protected goals = signal<GoalDto[]>([]);
  protected loading = signal(true);
  
  protected showForm = signal(false);
  protected editingId = signal<number | null>(null);
  
  // Form fields
  protected fTitle = '';
  protected fTarget = 0;
  protected fCurrent = 0;
  protected fCurrency: Currency = 'KHR';
  protected fDate = '';

  ngOnInit() {
    this.load();
  }

  load() {
    this.api.listGoals().subscribe(res => {
      this.goals.set(res);
      this.loading.set(false);
    });
  }

  getPct(g: GoalDto): number {
    if (g.targetAmountMinor <= 0) return 0;
    const pct = (g.currentAmountMinor / g.targetAmountMinor) * 100;
    return Math.min(100, Math.max(0, Math.round(pct)));
  }

  fmt(minor: number, cur: Currency) {
    return formatMinor(minor, cur);
  }

  openNew() {
    this.editingId.set(null);
    this.fTitle = '';
    this.fTarget = 0;
    this.fCurrent = 0;
    this.fCurrency = 'KHR';
    this.fDate = '';
    this.showForm.set(true);
  }

  openEdit(g: GoalDto) {
    this.editingId.set(g.id);
    this.fTitle = g.title;
    this.fTarget = g.currency === 'USD' ? g.targetAmountMinor / 100 : g.targetAmountMinor;
    this.fCurrent = g.currency === 'USD' ? g.currentAmountMinor / 100 : g.currentAmountMinor;
    this.fCurrency = g.currency;
    this.fDate = g.targetDate ? g.targetDate.split('T')[0] : '';
    this.showForm.set(true);
  }

  closeForm() {
    this.showForm.set(false);
  }

  saveGoal() {
    if (!this.fTitle || this.fTarget <= 0) return;
    
    const targetMinor = this.fCurrency === 'USD' ? Math.round(this.fTarget * 100) : Math.round(this.fTarget);
    const currentMinor = this.fCurrency === 'USD' ? Math.round(this.fCurrent * 100) : Math.round(this.fCurrent);
    
    const targetDate = this.fDate ? new Date(this.fDate).toISOString() : null;

    if (this.editingId()) {
      this.api.updateGoal(this.editingId()!, {
        title: this.fTitle,
        targetAmountMinor: targetMinor,
        currentAmountMinor: currentMinor,
        targetDate
      }).subscribe(() => {
        this.closeForm();
        this.load();
      });
    } else {
      this.api.createGoal({
        title: this.fTitle,
        targetAmountMinor: targetMinor,
        currency: this.fCurrency,
        targetDate
      }).subscribe(() => {
        this.closeForm();
        this.load();
      });
    }
  }

  async deleteGoal() {
    if (!this.editingId()) return;
    if (!(await this.tg.confirm('តើអ្នកពិតជាចង់លុបមែនទេ?'))) return;
    this.api.deleteGoal(this.editingId()!).subscribe(() => {
      this.closeForm();
      this.load();
    });
  }
}
