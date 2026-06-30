import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { DatePipe } from '@angular/common';
import { ApiService } from '../../core/api.service';
import { TelegramService } from '../../core/telegram.service';
import { Currency, Money, TontineDto } from '../../core/models';
import { formatMinor } from '../../core/money';

@Component({
  selector: 'app-tontine',
  imports: [FormsModule, DatePipe],
  template: `
    <div class="app-bar">
      <span class="app-bar__title">ឆេតៀម</span>
      <button class="icon-btn" (click)="openNew()" aria-label="new">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" width="20" height="20"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
      </button>
    </div>

    @if (loading()) {
      <p class="muted">កំពុងផ្ទុក…</p>
    } @else if (tontines().length === 0) {
      <div class="empty">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" width="40" height="40"><circle cx="9" cy="9" r="3"/><circle cx="15" cy="15" r="3"/><path d="M3.6 9a9 9 0 0114.8-3.2M20.4 15A9 9 0 015.6 18.2"/></svg>
        <p>មិនទាន់មានក្រុមឆេតៀមទេ</p>
        <button class="btn btn--primary empty__cta" (click)="openNew()">បង្កើតឆេតៀម</button>
      </div>
    } @else {
      <div class="list">
        @for (t of tontines(); track t.id) {
          <div class="tcard">
            <div class="tcard__top">
              <span class="tcard__title">{{ t.name }}</span>
              <button class="tcard__del" (click)="remove(t)" aria-label="delete">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" width="17" height="17"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 01-2 2H8a2 2 0 01-2-2L5 6m3 0V4a2 2 0 012-2h4a2 2 0 012 2v2"/></svg>
              </button>
            </div>

            <div class="tcard__pot">ប្រាក់ក្នុងមួយវេន៖ <strong class="money">{{ fmt(t.potPerRound) }}</strong></div>

            @if (t.isComplete) {
              <div class="tcard__done">បានបញ្ចប់គ្រប់វេនទាំងអស់ហើយ</div>
            } @else {
              <div class="tcard__next">
                វេនទី {{ t.currentRound }}/{{ t.memberCount }} · ដល់វេន <strong>{{ t.nextRecipient }}</strong>
                @if (t.nextDueDate) { <span class="tcard__due">{{ t.nextDueDate | date:'d MMM' }}</span> }
              </div>
            }

            <div class="tcard__bar"><div class="tcard__fill" [style.width.%]="progress(t)"></div></div>

            <div class="tmembers">
              @for (m of t.members; track m.id) {
                <span class="tmember"
                  [class.tmember--paid]="m.hasReceivedPayout"
                  [class.tmember--next]="!t.isComplete && m.payoutOrder === t.currentRound">
                  {{ m.payoutOrder }}. {{ m.name }}
                  @if (m.hasReceivedPayout) {
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" width="11" height="11"><polyline points="20 6 9 17 4 12"/></svg>
                  }
                </span>
              }
            </div>

            @if (!t.isComplete) {
              <button class="btn btn--primary tcard__adv" (click)="advance(t)" [disabled]="busy()">
                {{ t.nextRecipient }} បានទទួលរួច → វេនបន្ទាប់
              </button>
            }
          </div>
        }
      </div>
    }

    @if (showForm()) {
      <div class="modal-backdrop" (click)="closeForm()"></div>
      <div class="modal">
        <h3 class="modal-title">បង្កើតឆេតៀមថ្មី</h3>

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

        <div class="modal-actions">
          <button class="btn btn--ghost" (click)="closeForm()">បិទ</button>
          <button class="btn btn--primary" (click)="save()" [disabled]="busy()">រក្សាទុក</button>
        </div>
      </div>
    }
  `,
  styles: [`
    :host { display:block; padding:var(--space-4); max-width:600px; margin:0 auto; width:100%; }
    .muted { color:var(--text-muted); font-size:14px; padding:var(--space-4) 0; text-align:center; }
    .empty__cta { width:auto; padding:11px 18px; margin-top:var(--space-2); }

    .list { display:flex; flex-direction:column; gap:var(--space-3); }
    .tcard { background:var(--surface); border:0.5px solid var(--hairline); border-radius:var(--radius-lg); padding:var(--space-4); }
    .tcard__top { display:flex; align-items:center; justify-content:space-between; margin-bottom:var(--space-2); }
    .tcard__title { font-size:16px; font-weight:600; }
    .tcard__del { background:none; border:none; color:var(--text-muted); cursor:pointer; padding:4px; display:flex; }
    .tcard__del:active { color:var(--danger); }
    .tcard__pot { font-size:13px; color:var(--text-muted); margin-bottom:var(--space-2); }
    .tcard__pot .money { color:var(--text); font-weight:600; }
    .tcard__next { font-size:13px; color:var(--text); margin-bottom:var(--space-2); }
    .tcard__due { color:var(--text-muted); font-size:12px; margin-left:4px; }
    .tcard__done { font-size:13px; color:var(--success); font-weight:500; margin-bottom:var(--space-2); }

    .tcard__bar { height:6px; background:var(--bg); border-radius:99px; overflow:hidden; margin-bottom:var(--space-3); }
    .tcard__fill { height:100%; background:var(--accent); border-radius:99px; transition:width .4s ease; }

    .tmembers { display:flex; flex-wrap:wrap; gap:6px; margin-bottom:var(--space-3); }
    .tmember {
      display:inline-flex; align-items:center; gap:4px;
      font-size:12px; padding:4px 9px; border-radius:99px;
      background:var(--bg); color:var(--text-muted); border:0.5px solid var(--hairline);
    }
    .tmember--paid { color:var(--success); border-color:var(--success-soft); background:var(--success-soft); }
    .tmember--next { color:var(--accent); border-color:var(--accent); font-weight:600; }
    .tcard__adv { margin-top:2px; }

    .modal-backdrop { position:fixed; inset:0; background:rgba(0,0,0,0.5); z-index:1000; }
    .modal { position:fixed; bottom:0; left:50%; transform:translateX(-50%); width:100%; max-width:500px; background:var(--surface); border-radius:var(--radius-xl) var(--radius-xl) 0 0; padding:var(--space-5); padding-bottom:calc(var(--space-5) + var(--safe-bottom)); z-index:1001; box-shadow:0 -4px 20px rgba(0,0,0,0.12); }
    .modal-title { font-size:18px; font-weight:600; margin-bottom:var(--space-4); text-align:center; }
    .form-group { margin-bottom:var(--space-3); }
    .form-group label { display:block; font-size:12.5px; color:var(--text-muted); margin-bottom:var(--space-2); }
    .form-group.two { display:flex; gap:var(--space-3); }
    .form-group.two > div { flex:1; }
    .input-with-cur { display:flex; gap:var(--space-2); }
    .cur-select { width:84px; flex-shrink:0; }
    .area { resize:none; line-height:1.7; }
    .err { color:var(--danger); font-size:13px; margin:0 0 var(--space-2); }
    .modal-actions { display:flex; gap:var(--space-3); margin-top:var(--space-4); }
    .modal-actions .btn { flex:1; }
  `],
})
export class TontineComponent implements OnInit {
  private api = inject(ApiService);
  private tg = inject(TelegramService);

  protected tontines = signal<TontineDto[]>([]);
  protected loading = signal(true);
  protected showForm = signal(false);
  protected busy = signal(false);
  protected err = signal<string | null>(null);

  protected fName = '';
  protected fContribution = 0;
  protected fCurrency: Currency = 'KHR';
  protected fInterval = 30;
  protected fStart = new Date().toISOString().slice(0, 10);
  protected fMembers = '';

  ngOnInit(): void { this.load(); }

  private load(): void {
    this.loading.set(true);
    this.api.listTontines().subscribe({
      next: (res) => { this.tontines.set(res); this.loading.set(false); },
      error: () => this.loading.set(false),
    });
  }

  protected fmt = (m: Money) => formatMinor(m.amountMinor, m.currency);

  protected progress(t: TontineDto): number {
    if (t.memberCount <= 0) return 0;
    return Math.min(100, Math.round(((t.currentRound - 1) / t.memberCount) * 100));
  }

  openNew(): void {
    this.fName = '';
    this.fContribution = 0;
    this.fCurrency = 'KHR';
    this.fInterval = 30;
    this.fStart = new Date().toISOString().slice(0, 10);
    this.fMembers = '';
    this.err.set(null);
    this.showForm.set(true);
  }

  closeForm(): void { this.showForm.set(false); }

  save(): void {
    const names = this.fMembers.split('\n').map((n) => n.trim()).filter((n) => n.length > 0);
    if (!this.fName.trim()) { this.err.set('សូមបញ្ចូលឈ្មោះក្រុម'); return; }
    if (this.fContribution <= 0) { this.err.set('សូមបញ្ចូលប្រាក់ចូល'); return; }
    if (names.length < 2) { this.err.set('ត្រូវការសមាជិកយ៉ាងតិច ២ នាក់'); return; }

    const contributionMinor = this.fCurrency === 'USD'
      ? Math.round(this.fContribution * 100)
      : Math.round(this.fContribution);

    this.busy.set(true);
    this.api.createTontine({
      name: this.fName.trim(),
      contributionMinor,
      currency: this.fCurrency,
      intervalDays: this.fInterval > 0 ? this.fInterval : 30,
      startDate: new Date(this.fStart).toISOString(),
      memberNames: names,
    }).subscribe({
      next: () => { this.busy.set(false); this.closeForm(); this.load(); },
      error: (e) => { this.busy.set(false); this.err.set(e?.error?.error || 'រក្សាទុកមិនបាន'); },
    });
  }

  advance(t: TontineDto): void {
    if (this.busy()) return;
    this.busy.set(true);
    this.api.advanceTontine(t.id).subscribe({
      next: () => { this.busy.set(false); this.tg.haptic(); this.load(); },
      error: () => this.busy.set(false),
    });
  }

  async remove(t: TontineDto): Promise<void> {
    if (!(await this.tg.confirm(`លុបឆេតៀម "${t.name}"?`))) return;
    this.api.deleteTontine(t.id).subscribe(() => this.load());
  }
}
