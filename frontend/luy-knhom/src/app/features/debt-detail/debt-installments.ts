import { Component, inject, signal, ChangeDetectionStrategy } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { ApiService } from '../../core/api.service';
import { TelegramService } from '../../core/telegram.service';

/** Full page: /debts/:id/installments — split a debt into N smaller installments. */
@Component({
  selector: 'app-debt-installments',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule],
  template: `
    <header class="ah">
      <button class="ah__back" (click)="back()" aria-label="back">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" width="20" height="20"><polyline points="15 18 9 12 15 6"/></svg>
      </button>
      <h1 class="ah__title">បង់រំលស់</h1>
      <span style="width:40px"></span>
    </header>

    <p class="hint">បំណុលនេះនឹងត្រូវបំបែកជាបំណុលតូចៗ (Installments)។</p>

    <div class="form-group">
      <label>ចំនួនដង (ឧ. 4)</label>
      <input class="field" type="number" [(ngModel)]="instCount" />
    </div>
    <div class="form-group">
      <label>គម្លាតថ្ងៃពីមួយទៅមួយ (ឧ. 7 សម្រាប់មួយសប្ដាហ៍)</label>
      <input class="field" type="number" [(ngModel)]="instInterval" />
    </div>

    @if (err()) { <p class="err">{{ err() }}</p> }

    <button class="save" [disabled]="instCount <= 1 || instInterval <= 0 || busy()" (click)="createInstallments()">
      {{ busy() ? 'កំពុងបង្កើត…' : 'បង្កើត' }}
    </button>
  `,
  styles: [`
    :host { display:block; padding:var(--space-4); max-width:600px; margin:0 auto; width:100%; }
    .ah { display:flex; align-items:center; justify-content:space-between; margin-bottom:var(--space-4); }
    .ah__title { font-size:17px; font-weight:600; }
    .ah__back {
      display:flex; align-items:center; justify-content:center; width:40px; height:40px;
      border:0.5px solid var(--hairline); background:var(--surface); border-radius:50%;
      color:var(--text); cursor:pointer; transition:background .15s ease, transform .12s ease;
    }
    .ah__back:active { transform:scale(0.94); background:var(--bg); }

    .hint { font-size:13px; color:var(--text-muted); margin:0 0 var(--space-4); line-height:1.6; }
    .form-group { margin-bottom:var(--space-4); }
    .form-group label { display:block; font-size:12.5px; color:var(--text-muted); margin-bottom:var(--space-2); }
    .err { color:var(--danger); font-size:13px; margin:0 0 var(--space-2); }

    .save {
      width:100%; margin-top:var(--space-3); background:var(--accent); color:var(--accent-text);
      border:none; border-radius:var(--radius-md); padding:15px; font-size:15px; font-weight:600;
      cursor:pointer; font-family:var(--font-app); transition:opacity 0.15s;
    }
    .save:disabled { opacity:0.45; cursor:not-allowed; }
  `],
})
export class DebtInstallmentsComponent {
  private api = inject(ApiService);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private tg = inject(TelegramService);

  private id = Number(this.route.snapshot.paramMap.get('id'));
  protected busy = signal(false);
  protected err = signal<string | null>(null);

  protected instCount = 2;
  protected instInterval = 7;

  back(): void {
    this.router.navigate(['/debts', this.id]);
  }

  createInstallments(): void {
    if (this.busy() || this.instCount <= 1 || this.instInterval <= 0) return;
    this.busy.set(true);
    this.err.set(null);
    this.api.createInstallments(this.id, {
      count: this.instCount,
      intervalDays: this.instInterval,
    }).subscribe({
      next: () => {
        this.busy.set(false);
        this.tg.haptic();
        // The original debt is cancelled and replaced by the new installments —
        // go back to the list so the user sees all of them.
        this.tg.alert('បានបំបែកជាការបង់រំលស់ជោគជ័យ។');
        this.router.navigateByUrl('/debts');
      },
      error: (e) => {
        this.busy.set(false);
        this.err.set(e?.error?.error || 'បរាជ័យ');
      },
    });
  }
}
