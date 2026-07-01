import { Component, OnInit, inject, signal, ChangeDetectionStrategy } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { ApiService } from '../../core/api.service';
import { TelegramService } from '../../core/telegram.service';
import { Currency, DebtDirection } from '../../core/models';
import { toMinor } from '../../core/money';

/** Full page: /debts/:id/edit — edit a debt's direction, amount, due date, note. */
@Component({
  selector: 'app-debt-edit',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule],
  template: `
    <header class="ah">
      <button class="ah__back" (click)="back()" aria-label="back">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" width="20" height="20"><polyline points="15 18 9 12 15 6"/></svg>
      </button>
      <h1 class="ah__title">កែប្រែបំណុល</h1>
      <span style="width:40px"></span>
    </header>

    @if (loaded()) {
      <div class="seg">
        <button class="seg__b" [class.seg__b--income]="editDir() === 'Receivable'" (click)="editDir.set('Receivable')">គេជំពាក់ខ្ញុំ</button>
        <button class="seg__b" [class.seg__b--expense]="editDir() === 'Payable'" (click)="editDir.set('Payable')">ខ្ញុំជំពាក់គេ</button>
      </div>

      <div class="form-group">
        <label>ចំនួនទឹកប្រាក់ ({{ currency }})</label>
        <input class="field money" type="number" inputmode="decimal" [(ngModel)]="editAmount" />
      </div>
      <div class="form-group">
        <label>ថ្ងៃផុតកំណត់ (មិនបង្ខំ)</label>
        <input class="field" type="date" [(ngModel)]="editDue" />
      </div>
      <div class="form-group">
        <label>កំណត់ចំណាំ</label>
        <input class="field" [(ngModel)]="editNote" placeholder="ចំណាំ" />
      </div>

      @if (err()) { <p class="err">{{ err() }}</p> }

      <button class="save" [disabled]="editAmount <= 0 || busy()" (click)="saveEdit()">
        {{ busy() ? 'កំពុងរក្សាទុក…' : 'រក្សាទុក' }}
      </button>
    } @else {
      <p class="muted">កំពុងផ្ទុក…</p>
    }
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

    .seg { margin-bottom:var(--space-4); }
    .form-group { margin-bottom:var(--space-4); }
    .form-group label { display:block; font-size:12.5px; color:var(--text-muted); margin-bottom:var(--space-2); }
    .err { color:var(--danger); font-size:13px; margin:0 0 var(--space-2); }
    .muted { color:var(--text-muted); text-align:center; padding:var(--space-6) 0; }

    .save {
      width:100%; margin-top:var(--space-5); background:var(--accent); color:var(--accent-text);
      border:none; border-radius:var(--radius-md); padding:15px; font-size:15px; font-weight:600;
      cursor:pointer; font-family:var(--font-app); transition:opacity 0.15s;
    }
    .save:disabled { opacity:0.45; cursor:not-allowed; }
  `],
})
export class DebtEditComponent implements OnInit {
  private api = inject(ApiService);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private tg = inject(TelegramService);

  private id = Number(this.route.snapshot.paramMap.get('id'));
  protected loaded = signal(false);
  protected busy = signal(false);
  protected err = signal<string | null>(null);

  protected editDir = signal<DebtDirection>('Receivable');
  protected editAmount = 0;
  protected editDue = '';
  protected editNote = '';
  protected currency: Currency = 'KHR';

  ngOnInit(): void {
    this.api.getDebt(this.id).subscribe({
      next: (det) => {
        const d = det.debt;
        this.editDir.set(d.direction);
        this.currency = d.principal.currency;
        this.editAmount = d.principal.currency === 'USD' ? d.principal.amountMinor / 100 : d.principal.amountMinor;
        this.editDue = d.dueDate ? d.dueDate.slice(0, 10) : '';
        this.editNote = d.note || '';
        this.loaded.set(true);
      },
      error: () => {},
    });
  }

  back(): void {
    this.router.navigate(['/debts', this.id]);
  }

  saveEdit(): void {
    if (this.editAmount <= 0 || this.busy()) return;
    this.busy.set(true);
    this.err.set(null);
    this.api.updateDebt(this.id, {
      direction: this.editDir(),
      principalMinor: toMinor(this.editAmount, this.currency),
      dueDate: this.editDue ? new Date(this.editDue).toISOString() : null,
      note: this.editNote.trim() || null,
    }).subscribe({
      next: () => { this.busy.set(false); this.tg.haptic(); this.back(); },
      error: (e) => { this.busy.set(false); this.err.set(e?.error?.error || `រក្សាទុកមិនបាន (${e?.status ?? '?'})`); },
    });
  }
}
