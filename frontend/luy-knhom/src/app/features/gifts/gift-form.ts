import { Component, inject, signal, ChangeDetectionStrategy } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { ApiService } from '../../core/api.service';
import { TelegramService } from '../../core/telegram.service';
import { Currency, GiftDirection, SocialEventType } from '../../core/models';
import { toMinor } from '../../core/money';

interface EventOption { value: SocialEventType; label: string; }

/** Full page: /gifts/new — record a gift given or received. */
@Component({
  selector: 'app-gift-form',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule],
  template: `
    <header class="ah">
      <button class="ah__back" (click)="back()" aria-label="back">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" width="20" height="20"><polyline points="15 18 9 12 15 6"/></svg>
      </button>
      <h1 class="ah__title">បន្ថែមជំនួន</h1>
      <span style="width:40px"></span>
    </header>

    <div class="seg">
      <button [class.seg__on]="fDirection === 'Given'" (click)="fDirection = 'Given'">ខ្ញុំបានឱ្យ</button>
      <button [class.seg__on]="fDirection === 'Received'" (click)="fDirection = 'Received'">ខ្ញុំបានទទួល</button>
    </div>

    <div class="form-group">
      <label>ឈ្មោះ​អ្នក​ពាក់ព័ន្ធ</label>
      <input type="text" class="field" [(ngModel)]="fPersonName" placeholder="ឧ. សុខ">
    </div>

    <div class="form-group">
      <label>ចំនួនទឹកប្រាក់</label>
      <div class="input-with-cur">
        <input type="number" class="field" [(ngModel)]="fAmount" placeholder="0">
        <select class="field cur-select" [(ngModel)]="fCurrency">
          <option value="KHR">KHR</option>
          <option value="USD">USD</option>
        </select>
      </div>
    </div>

    <div class="form-group">
      <label>ឱកាស</label>
      <select class="field" [(ngModel)]="fEventType">
        @for (o of eventOptions; track o.value) {
          <option [value]="o.value">{{ o.label }}</option>
        }
      </select>
    </div>

    <div class="form-group">
      <label>ឈ្មោះ​ឱកាស (Optional)</label>
      <input type="text" class="field" [(ngModel)]="fEventName" placeholder="ឧ. មង្គលការ​បង​សុខ">
    </div>

    <div class="form-group">
      <label>ថ្ងៃ</label>
      <input type="date" class="field" [(ngModel)]="fDate">
    </div>

    <button class="save" [disabled]="!fPersonName.trim() || fAmount <= 0 || saving()" (click)="save()">
      {{ saving() ? 'កំពុងរក្សាទុក…' : 'រក្សាទុក' }}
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

    .seg { display:flex; gap:var(--space-2); margin-bottom:var(--space-4); background:var(--bg); padding:4px; border-radius:var(--radius-md); }
    .seg button { flex:1; padding:var(--space-2); border:none; background:none; border-radius:var(--radius-sm); font-size:13px; font-weight:500; color:var(--text-muted); cursor:pointer; font-family:var(--font-app); }
    .seg__on { background:var(--surface)!important; color:var(--text)!important; box-shadow:0 1px 2px rgba(0,0,0,.06); }

    .form-group { margin-bottom:var(--space-3); }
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
export class GiftFormComponent {
  private api = inject(ApiService);
  private router = inject(Router);
  private tg = inject(TelegramService);

  protected saving = signal(false);

  protected eventOptions: EventOption[] = [
    { value: 'Wedding', label: 'មង្គលការ' },
    { value: 'Funeral', label: 'បុណ្យសព' },
    { value: 'Housewarming', label: 'ឡើងផ្ទះ' },
    { value: 'Birthday', label: 'ខួបកំណើត' },
    { value: 'Monk', label: 'បុណ្យ' },
    { value: 'NewYear', label: 'ចូលឆ្នាំ' },
    { value: 'PchumBen', label: 'ភ្ជុំបិណ្ឌ' },
    { value: 'Other', label: 'ផ្សេងៗ' },
  ];

  protected fDirection: GiftDirection = 'Given';
  protected fPersonName = '';
  protected fAmount = 0;
  protected fCurrency: Currency = 'KHR';
  protected fEventType: SocialEventType = 'Wedding';
  protected fEventName = '';
  protected fDate = new Date().toISOString().split('T')[0];

  back(): void {
    this.router.navigateByUrl('/gifts');
  }

  save(): void {
    if (!this.fPersonName.trim() || this.fAmount <= 0) return;
    this.saving.set(true);
    this.api.createGift({
      direction: this.fDirection,
      amountMinor: toMinor(this.fAmount, this.fCurrency),
      currency: this.fCurrency,
      eventType: this.fEventType,
      personName: this.fPersonName.trim(),
      eventName: this.fEventName.trim() || null,
      date: this.fDate ? new Date(this.fDate).toISOString() : null,
    }).subscribe({
      next: () => { this.saving.set(false); this.tg.haptic(); this.back(); },
      error: () => this.saving.set(false),
    });
  }
}
