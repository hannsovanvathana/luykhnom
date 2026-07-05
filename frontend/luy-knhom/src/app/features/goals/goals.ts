import { Component, OnInit, inject, signal, ChangeDetectionStrategy } from '@angular/core';
import { Router } from '@angular/router';
import { ApiService } from '../../core/api.service';
import { Currency, GoalDto } from '../../core/models';
import { formatMinor } from '../../core/money';
import { DatePipe } from '@angular/common';

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'app-goals',
  imports: [DatePipe],
  template: `
    <div class="app-bar">
      <button class="icon-btn" type="button" (click)="back()" aria-label="back">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" width="20" height="20"><polyline points="15 18 9 12 15 6"/></svg>
      </button>
      <span class="app-bar__title">គោលដៅសន្សំ</span>
      <button class="icon-btn" type="button" (click)="openNew()" aria-label="new">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" width="20" height="20"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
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
        <button class="btn btn--primary empty__cta" (click)="openNew()">បង្កើតគោលដៅ</button>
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
    .goal-card__date { color:var(--text-muted); }

    .empty { text-align:center; padding:var(--space-6) 0; color:var(--text-muted); }
    .empty__icon { display:flex; justify-content:center; color:var(--text-muted); margin-bottom:var(--space-3); }
    .empty p { margin-bottom:var(--space-3); }
    .empty__cta { width:auto; padding:11px 18px; margin-top:var(--space-2); }
  `]
})
export class GoalsComponent implements OnInit {
  private api = inject(ApiService);
  private router = inject(Router);

  protected goals = signal<GoalDto[]>([]);
  protected loading = signal(true);

  ngOnInit() {
    this.load();
  }

  load() {
    this.api.listGoals().subscribe({
      next: res => {
        this.goals.set(res);
        this.loading.set(false);
      },
      error: () => this.loading.set(false),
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

  back() {
    this.router.navigateByUrl('/home');
  }

  openNew() {
    this.router.navigateByUrl('/goals/new');
  }

  openEdit(g: GoalDto) {
    this.router.navigate(['/goals', g.id, 'edit']);
  }
}
