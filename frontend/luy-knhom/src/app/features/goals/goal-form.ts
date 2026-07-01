import { Component, OnInit, inject, signal, ChangeDetectionStrategy } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { ApiService } from '../../core/api.service';
import { TelegramService } from '../../core/telegram.service';
import { Currency, GoalDto } from '../../core/models';

/** Full page for both /goals/new and /goals/:id/edit — one component, one route pattern. */
@Component({
  selector: 'app-goal-form',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule],
  template: `
    <header class="ah">
      <button class="ah__back" (click)="back()" aria-label="back">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" width="20" height="20"><polyline points="15 18 9 12 15 6"/></svg>
      </button>
      <h1 class="ah__title">{{ editingId() ? 'កែប្រែគោលដៅ' : 'បង្កើតគោលដៅថ្មី' }}</h1>
      @if (editingId()) {
        <button class="ah__del" (click)="deleteGoal()" aria-label="delete">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" width="20" height="20"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 01-2 2H8a2 2 0 01-2-2L5 6m3 0V4a2 2 0 012-2h4a2 2 0 012 2v2"/></svg>
        </button>
      } @else { <span style="width:40px"></span> }
    </header>

    <div class="form-group">
      <label>ឈ្មោះគោលដៅ</label>
      <input type="text" class="field" [(ngModel)]="fTitle" placeholder="ឧ. ទិញកុំព្យូទ័រ">
    </div>

    <div class="form-group">
      <label>ចំនួនទឹកប្រាក់គោលដៅ</label>
      <div class="input-with-cur">
        <input type="number" class="field" [(ngModel)]="fTarget" placeholder="0">
        <select class="field cur-select" [(ngModel)]="fCurrency" [disabled]="editingId() !== null">
          <option value="KHR">KHR</option>
          <option value="USD">USD</option>
        </select>
      </div>
    </div>

    @if (editingId()) {
      <div class="form-group">
        <label>ចំនួនសន្សំបានបច្ចុប្បន្ន</label>
        <input type="number" class="field" [(ngModel)]="fCurrent" placeholder="0">
      </div>
    }

    <div class="form-group">
      <label>ថ្ងៃកំណត់ (Optional)</label>
      <input type="date" class="field" [(ngModel)]="fDate">
    </div>

    <button class="save" [disabled]="!fTitle.trim() || fTarget <= 0" (click)="saveGoal()">រក្សាទុក</button>
  `,
  styles: [`
    :host { display:block; padding:var(--space-4); max-width:600px; margin:0 auto; width:100%; }
    .ah { display:flex; align-items:center; justify-content:space-between; margin-bottom:var(--space-4); }
    .ah__title { font-size:17px; font-weight:600; }
    .ah__back, .ah__del {
      display:flex; align-items:center; justify-content:center; width:40px; height:40px;
      border:0.5px solid var(--hairline); background:var(--surface); border-radius:50%;
      color:var(--text); cursor:pointer; transition:background .15s ease, transform .12s ease;
    }
    .ah__back:active, .ah__del:active { transform:scale(0.94); background:var(--bg); }
    .ah__del { color:var(--danger); }

    .form-group { margin-bottom:var(--space-4); }
    .form-group label { display:block; font-size:12.5px; color:var(--text-muted); margin-bottom:var(--space-2); }
    .input-with-cur { display:flex; gap:var(--space-2); }
    .cur-select { width:80px; flex-shrink:0; }

    .save {
      width:100%; margin-top:var(--space-5); background:var(--accent); color:var(--accent-text);
      border:none; border-radius:var(--radius-md); padding:15px; font-size:15px; font-weight:600;
      cursor:pointer; font-family:var(--font-app); transition:opacity 0.15s;
    }
    .save:disabled { opacity:0.45; cursor:not-allowed; }
  `],
})
export class GoalFormComponent implements OnInit {
  private api = inject(ApiService);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private tg = inject(TelegramService);

  protected editingId = signal<number | null>(null);
  protected fTitle = '';
  protected fTarget = 0;
  protected fCurrent = 0;
  protected fCurrency: Currency = 'KHR';
  protected fDate = '';

  ngOnInit(): void {
    const idParam = this.route.snapshot.paramMap.get('id');
    if (idParam) {
      const id = Number(idParam);
      this.editingId.set(id);
      this.api.listGoals().subscribe({
        next: (goals) => {
          const g = goals.find((x) => x.id === id);
          if (g) this.fillFrom(g);
        },
        error: () => {},
      });
    }
  }

  private fillFrom(g: GoalDto): void {
    this.fTitle = g.title;
    this.fTarget = g.currency === 'USD' ? g.targetAmountMinor / 100 : g.targetAmountMinor;
    this.fCurrent = g.currency === 'USD' ? g.currentAmountMinor / 100 : g.currentAmountMinor;
    this.fCurrency = g.currency;
    this.fDate = g.targetDate ? g.targetDate.split('T')[0] : '';
  }

  back(): void {
    this.router.navigateByUrl('/goals');
  }

  saveGoal(): void {
    if (!this.fTitle.trim() || this.fTarget <= 0) return;

    const targetMinor = this.fCurrency === 'USD' ? Math.round(this.fTarget * 100) : Math.round(this.fTarget);
    const currentMinor = this.fCurrency === 'USD' ? Math.round(this.fCurrent * 100) : Math.round(this.fCurrent);
    const targetDate = this.fDate ? new Date(this.fDate).toISOString() : null;

    const id = this.editingId();
    if (id) {
      this.api.updateGoal(id, {
        title: this.fTitle,
        targetAmountMinor: targetMinor,
        currentAmountMinor: currentMinor,
        targetDate,
      }).subscribe({
        next: () => { this.tg.haptic(); this.back(); },
        error: () => { this.tg.alert('រក្សាទុកមិនបាន'); },
      });
    } else {
      this.api.createGoal({
        title: this.fTitle,
        targetAmountMinor: targetMinor,
        currency: this.fCurrency,
        targetDate,
      }).subscribe({
        next: () => { this.tg.haptic(); this.back(); },
        error: () => { this.tg.alert('រក្សាទុកមិនបាន'); },
      });
    }
  }

  async deleteGoal(): Promise<void> {
    const id = this.editingId();
    if (!id) return;
    if (!(await this.tg.confirm('តើអ្នកពិតជាចង់លុបមែនទេ?'))) return;
    this.api.deleteGoal(id).subscribe({
      next: () => { this.tg.haptic(); this.back(); },
      error: () => { this.tg.alert('លុបមិនបាน'); },
    });
  }
}
