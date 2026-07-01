import { Component, inject, signal, ChangeDetectionStrategy } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { ApiService } from '../../core/api.service';
import { Currency } from '../../core/models';

/** Full page: /tontine/new — create a rotating savings group (ឆេតៀម). */
@Component({
  selector: 'app-tontine-form',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule],
  template: `
    <header class="ah">
      <button class="ah__back" (click)="back()" aria-label="back">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" width="20" height="20"><polyline points="15 18 9 12 15 6"/></svg>
      </button>
      <h1 class="ah__title">បង្កើតឆេតៀមថ្មី</h1>
      <span style="width:40px"></span>
    </header>

    <div class="form-group">
      <label>ឈ្មោះក្រុម</label>
      <input type="text" class="field" [(ngModel)]="fName" placeholder="ឧ. ឆេតៀមការិយាល័យ">
    </div>

    <div class="form-group">
      <label>ប្រាក់ចូលម្នាក់ក្នុងមួយវេន</label>
      <div class="input-with-cur">
        <input type="number" class="field" [(ngModel)]="fContribution" placeholder="0">
        <select class="field cur-select" [(ngModel)]="fCurrency">
          <option value="KHR">KHR</option>
          <option value="USD">USD</option>
        </select>
      </div>
    </div>

    <div class="form-group two">
      <div>
        <label>រយៈពេលវេន (ថ្ងៃ)</label>
        <input type="number" class="field" [(ngModel)]="fInterval" placeholder="30">
      </div>
      <div>
        <label>ថ្ងៃចាប់ផ្ដើម</label>
        <input type="date" class="field" [(ngModel)]="fStart">
      </div>
    </div>

    <div class="form-group">
      <label>សមាជិក (មួយជួរម្នាក់ តាមលំដាប់ទទួល)</label>
      <textarea class="field area" rows="4" [(ngModel)]="fMembers" placeholder="សុខ&#10;ដារា&#10;..."></textarea>
    </div>

    @if (err()) { <p class="err">{{ err() }}</p> }

    <button class="save" [disabled]="busy()" (click)="save()">
      {{ busy() ? 'កំពុងរក្សាទុក…' : 'រក្សាទុក' }}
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

    .form-group { margin-bottom:var(--space-3); }
    .form-group label { display:block; font-size:12.5px; color:var(--text-muted); margin-bottom:var(--space-2); }
    .form-group.two { display:flex; gap:var(--space-3); }
    .form-group.two > div { flex:1; }
    .input-with-cur { display:flex; gap:var(--space-2); }
    .cur-select { width:84px; flex-shrink:0; }
    .area { resize:none; line-height:1.7; }
    .err { color:var(--danger); font-size:13px; margin:0 0 var(--space-2); }

    .save {
      width:100%; margin-top:var(--space-5); background:var(--accent); color:var(--accent-text);
      border:none; border-radius:var(--radius-md); padding:15px; font-size:15px; font-weight:600;
      cursor:pointer; font-family:var(--font-app); transition:opacity 0.15s;
    }
    .save:disabled { opacity:0.45; cursor:not-allowed; }
  `],
})
export class TontineFormComponent {
  private api = inject(ApiService);
  private router = inject(Router);

  protected busy = signal(false);
  protected err = signal<string | null>(null);

  protected fName = '';
  protected fContribution = 0;
  protected fCurrency: Currency = 'KHR';
  protected fInterval = 30;
  protected fStart = new Date().toISOString().slice(0, 10);
  protected fMembers = '';

  back(): void {
    this.router.navigateByUrl('/tontine');
  }

  save(): void {
    const names = this.fMembers.split('\n').map((n) => n.trim()).filter((n) => n.length > 0);
    if (!this.fName.trim()) { this.err.set('សូមបញ្ចូលឈ្មោះក្រុម'); return; }
    if (this.fContribution <= 0) { this.err.set('សូមបញ្ចូលប្រាក់ចូល'); return; }
    if (names.length < 2) { this.err.set('ត្រូវការសមាជិកយ៉ាងតិច ២ នាក់'); return; }

    const contributionMinor = this.fCurrency === 'USD'
      ? Math.round(this.fContribution * 100)
      : Math.round(this.fContribution);

    this.busy.set(true);
    this.err.set(null);
    this.api.createTontine({
      name: this.fName.trim(),
      contributionMinor,
      currency: this.fCurrency,
      intervalDays: this.fInterval > 0 ? this.fInterval : 30,
      startDate: new Date(this.fStart).toISOString(),
      memberNames: names,
    }).subscribe({
      next: () => { this.busy.set(false); this.back(); },
      error: (e) => { this.busy.set(false); this.err.set(e?.error?.error || 'រក្សាទុកមិនបាន'); },
    });
  }
}
