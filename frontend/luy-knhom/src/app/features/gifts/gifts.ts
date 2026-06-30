import { Component, OnInit, inject, signal } from '@angular/core';
import { ApiService } from '../../core/api.service';
import { TelegramService } from '../../core/telegram.service';
import { Currency, GiftDto, GiftDirection, GiftReciprocityDto, SocialEventType } from '../../core/models';
import { formatMinor, toMinor } from '../../core/money';
import { FormsModule } from '@angular/forms';
import { DatePipe } from '@angular/common';

interface EventOption { value: SocialEventType; label: string; }

@Component({
  selector: 'app-gifts',
  imports: [FormsModule, DatePipe],
  template: `
    <div class="app-bar">
      <span class="app-bar__title">គ្រឿងជំនួន</span>
      <button class="app-bar__action" (click)="openNew()">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="20" height="20"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
      </button>
    </div>

    @if (loading()) {
      <p class="empty">កំពុងផ្ទុក…</p>
    } @else {
      <!-- Reciprocity: who you owe socially -->
      @if (reciprocity().length > 0) {
        <h2 class="lbl">តុល្យភាពជំនួន (Reciprocity)</h2>
        <section class="card">
          @for (r of reciprocity(); track r.personId + r.currency) {
            <div class="recip hairline-b">
              <div class="recip__l">
                <span class="recip__name">{{ r.personName }}</span>
                <span class="recip__sub">ឱ្យ {{ fmt(r.givenMinor, r.currency) }} · ទទួល {{ fmt(r.receivedMinor, r.currency) }}</span>
              </div>
              <div class="recip__net" [class.recip__net--owed]="r.netMinor < 0" [class.recip__net--up]="r.netMinor > 0">
                {{ r.netMinor < 0 ? '−' : (r.netMinor > 0 ? '+' : '') }}{{ fmt(absMinor(r.netMinor), r.currency) }}
              </div>
            </div>
          }
          <p class="hint">តម្លៃ​អវិជ្ជមាន​ (ក្រហម) = អ្នកបានឱ្យ​ច្រើនជាងទទួល​មកវិញ។</p>
        </section>
      }

      <h2 class="lbl">ប្រវត្តិជំនួន</h2>
      @if (gifts().length === 0) {
        <div class="empty">
          <p>មិនទាន់មានកំណត់ត្រាជំនួនទេ</p>
          <button class="btn btn--primary" (click)="openNew()">បន្ថែមជំនួន</button>
        </div>
      } @else {
        <div class="list">
          @for (g of gifts(); track g.id) {
            <div class="gift hairline-b">
              <div class="gift__l">
                <span class="gift__name">{{ g.personName }}</span>
                <span class="gift__sub">{{ eventLabel(g.eventType) }}{{ g.eventName ? ' · ' + g.eventName : '' }} · {{ g.date | date:'dd MMM yyyy' }}</span>
              </div>
              <div class="gift__r">
                <span class="gift__amt" [class.gift__amt--in]="g.direction === 'Received'" [class.gift__amt--out]="g.direction === 'Given'">
                  {{ g.direction === 'Received' ? '+' : '−' }}{{ fmt(g.amount.amountMinor, g.amount.currency) }}
                </span>
                <button class="gift__del" (click)="remove(g)" aria-label="delete">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" width="16" height="16"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 01-2 2H8a2 2 0 01-2-2L5 6"/><path d="M10 11v6M14 11v6"/></svg>
                </button>
              </div>
            </div>
          }
        </div>
      }
    }

    @if (showForm()) {
      <div class="modal-backdrop" (click)="closeForm()"></div>
      <div class="modal">
        <h3 class="modal-title">បន្ថែមជំនួន</h3>

        <div class="seg">
          <button [class.seg__on]="fDirection === 'Given'" (click)="fDirection = 'Given'">ខ្ញុំបានឱ្យ</button>
          <button [class.seg__on]="fDirection === 'Received'" (click)="fDirection = 'Received'">ខ្ញុំបានទទួល</button>
        </div>

        <div class="form-group">
          <label>ឈ្មោះ​អ្នក​ពាក់ព័ន្ធ</label>
          <input type="text" class="input" [(ngModel)]="fPersonName" placeholder="ឧ. សុខ">
        </div>

        <div class="form-group">
          <label>ចំនួនទឹកប្រាក់</label>
          <div class="input-with-cur">
            <input type="number" class="input" [(ngModel)]="fAmount" placeholder="0">
            <select class="input cur-select" [(ngModel)]="fCurrency">
              <option value="KHR">KHR</option>
              <option value="USD">USD</option>
            </select>
          </div>
        </div>

        <div class="form-group">
          <label>ឱកាស</label>
          <select class="input" [(ngModel)]="fEventType">
            @for (o of eventOptions; track o.value) {
              <option [value]="o.value">{{ o.label }}</option>
            }
          </select>
        </div>

        <div class="form-group">
          <label>ឈ្មោះ​ឱកាស (Optional)</label>
          <input type="text" class="input" [(ngModel)]="fEventName" placeholder="ឧ. មង្គលការ​បង​សុខ">
        </div>

        <div class="form-group">
          <label>ថ្ងៃ</label>
          <input type="date" class="input" [(ngModel)]="fDate">
        </div>

        <div class="modal-actions">
          <button class="btn btn--secondary" (click)="closeForm()">បិទ</button>
          <button class="btn btn--primary" (click)="save()" [disabled]="saving()">រក្សាទុក</button>
        </div>
      </div>
    }
  `,
  styles: [`
    :host { display:block; padding:var(--space-4); max-width:600px; margin:0 auto; width:100%; }
    .lbl { font-size:12.5px; font-weight:600; color:var(--text-muted); margin:var(--space-4) 0 var(--space-2); text-transform:uppercase; letter-spacing:.04em; }
    .card { background:var(--surface); border:0.5px solid var(--hairline); border-radius:var(--radius-lg); padding:0 var(--space-4); }
    .list { display:flex; flex-direction:column; }

    .recip { display:flex; justify-content:space-between; align-items:center; padding:var(--space-3) 0; }
    .recip__l { display:flex; flex-direction:column; gap:2px; }
    .recip__name { font-size:14.5px; font-weight:600; }
    .recip__sub { font-size:12px; color:var(--text-muted); }
    .recip__net { font-size:15px; font-weight:700; font-variant-numeric:tabular-nums; color:var(--text-muted); }
    .recip__net--owed { color:var(--danger); }
    .recip__net--up { color:var(--success); }
    .hint { font-size:11.5px; color:var(--text-muted); padding:var(--space-2) 0 var(--space-3); }

    .gift { display:flex; justify-content:space-between; align-items:center; padding:var(--space-3) 0; }
    .gift__l { display:flex; flex-direction:column; gap:2px; min-width:0; }
    .gift__name { font-size:14.5px; font-weight:600; }
    .gift__sub { font-size:12px; color:var(--text-muted); }
    .gift__r { display:flex; align-items:center; gap:var(--space-3); }
    .gift__amt { font-size:14.5px; font-weight:600; font-variant-numeric:tabular-nums; }
    .gift__amt--in { color:var(--success); }
    .gift__amt--out { color:var(--danger); }
    .gift__del { background:none; border:none; color:var(--text-muted); padding:4px; cursor:pointer; }

    .empty { text-align:center; padding:var(--space-6) 0; color:var(--text-muted); }

    .seg { display:flex; gap:var(--space-2); margin-bottom:var(--space-4); background:var(--bg); padding:4px; border-radius:var(--radius-md); }
    .seg button { flex:1; padding:var(--space-2); border:none; background:none; border-radius:var(--radius-sm); font-size:13px; font-weight:500; color:var(--text-muted); cursor:pointer; }
    .seg__on { background:var(--surface)!important; color:var(--text)!important; box-shadow:0 1px 2px rgba(0,0,0,.06); }

    .modal-backdrop { position:fixed; inset:0; background:rgba(0,0,0,0.5); z-index:1000; }
    .modal { position:fixed; bottom:0; left:50%; transform:translateX(-50%); width:100%; max-width:500px; background:var(--surface); border-radius:var(--radius-xl) var(--radius-xl) 0 0; padding:var(--space-5); z-index:1001; box-shadow:0 -4px 20px rgba(0,0,0,0.1); max-height:90vh; overflow-y:auto; }
    .modal-title { font-size:18px; font-weight:600; margin-bottom:var(--space-4); text-align:center; }
    .form-group { margin-bottom:var(--space-3); }
    .form-group label { display:block; font-size:12.5px; color:var(--text-muted); margin-bottom:var(--space-2); }
    .input-with-cur { display:flex; gap:var(--space-2); }
    .cur-select { width:80px; flex-shrink:0; }
    .modal-actions { display:flex; gap:var(--space-3); margin-top:var(--space-5); }
  `]
})
export class GiftsComponent implements OnInit {
  private api = inject(ApiService);
  private tg = inject(TelegramService);

  protected gifts = signal<GiftDto[]>([]);
  protected reciprocity = signal<GiftReciprocityDto[]>([]);
  protected loading = signal(true);
  protected showForm = signal(false);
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

  // Form fields
  protected fDirection: GiftDirection = 'Given';
  protected fPersonName = '';
  protected fAmount = 0;
  protected fCurrency: Currency = 'KHR';
  protected fEventType: SocialEventType = 'Wedding';
  protected fEventName = '';
  protected fDate = '';

  ngOnInit() { this.load(); }

  load() {
    this.loading.set(true);
    this.api.listGifts().subscribe(res => {
      this.gifts.set(res);
      this.loading.set(false);
    });
    this.api.giftReciprocity().subscribe(res => this.reciprocity.set(res));
  }

  fmt(minor: number, cur: Currency) { return formatMinor(minor, cur); }
  absMinor(n: number) { return Math.abs(n); }
  eventLabel(t: SocialEventType) { return this.eventOptions.find(o => o.value === t)?.label ?? t; }

  openNew() {
    this.fDirection = 'Given';
    this.fPersonName = '';
    this.fAmount = 0;
    this.fCurrency = 'KHR';
    this.fEventType = 'Wedding';
    this.fEventName = '';
    this.fDate = new Date().toISOString().split('T')[0];
    this.showForm.set(true);
  }

  closeForm() { this.showForm.set(false); }

  save() {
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
      next: () => { this.saving.set(false); this.closeForm(); this.load(); },
      error: () => this.saving.set(false),
    });
  }

  async remove(g: GiftDto) {
    if (!(await this.tg.confirm('តើអ្នកពិតជាចង់លុបមែនទេ?'))) return;
    this.api.deleteGift(g.id).subscribe(() => this.load());
  }
}
