import { Component, OnInit, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { ApiService } from '../../core/api.service';
import { TelegramService } from '../../core/telegram.service';
import { DebtDetail, DebtDirection, KhqrResult } from '../../core/models';
import { formatMoney, toMinor } from '../../core/money';

@Component({
  selector: 'app-debt-detail',
  imports: [FormsModule, DatePipe],
  template: `
    <header class="dh">
      <button class="dh__icon" (click)="back()" aria-label="back">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" width="20" height="20"><polyline points="15 18 9 12 15 6"/></svg>
      </button>
      <h1 class="dh__title">ព័ត៌មានបំណុល</h1>
      <div class="dh__right">
        <button class="dh__icon" (click)="openEdit()" [disabled]="busy()" aria-label="edit">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" width="18" height="18"><path d="M11 4H4a2 2 0 00-2 2v14a2 2 0 002 2h14a2 2 0 002-2v-7"/><path d="M18.5 2.5a2.12 2.12 0 013 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
        </button>
        <button class="dh__icon dh__icon--del" (click)="remove()" [disabled]="busy()" aria-label="delete">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" width="19" height="19"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 01-2 2H8a2 2 0 01-2-2L5 6m3 0V4a2 2 0 012-2h4a2 2 0 012 2v2"/></svg>
        </button>
      </div>
    </header>

    @if (detail(); as det) {
      <section class="card">
        <div class="card__name">{{ det.debt.personName }}</div>
        <div class="card__dir">{{ det.debt.direction === 'Receivable' ? 'គេជំពាក់ខ្ញុំ' : 'ខ្ញុំជំពាក់គេ' }}</div>
        <div class="card__rem money">{{ formatMoney(det.debt.remaining) }}</div>
        <div class="card__meta">
          នៅសល់ពី {{ formatMoney(det.debt.principal) }} · សងរួច {{ formatMoney(det.debt.paid) }}
        </div>
        @if (det.debt.note) { <div class="card__note">{{ det.debt.note }}</div> }
      </section>

      @if (showEdit()) {
        <section class="editp card card--pad">
          <div class="seg editp__seg">
            <button class="seg__b" [class.seg__b--income]="editDir() === 'Receivable'" (click)="editDir.set('Receivable')">គេជំពាក់ខ្ញុំ</button>
            <button class="seg__b" [class.seg__b--expense]="editDir() === 'Payable'" (click)="editDir.set('Payable')">ខ្ញុំជំពាក់គេ</button>
          </div>
          <label class="editp__l">ចំនួនទឹកប្រាក់ ({{ det.debt.principal.currency }})</label>
          <input class="field money" type="number" inputmode="decimal" [(ngModel)]="editAmount" />
          <label class="editp__l">ថ្ងៃផុតកំណត់ (មិនបង្ខំ)</label>
          <input class="field" type="date" [(ngModel)]="editDue" />
          <label class="editp__l">កំណត់ចំណាំ</label>
          <input class="field" [(ngModel)]="editNote" placeholder="ចំណាំ" />
          <div class="editp__btns">
            <button class="act" (click)="showEdit.set(false)">បោះបង់</button>
            <button class="act act--accent" (click)="saveEdit(det)" [disabled]="editAmount <= 0 || busy()">រក្សាទុក</button>
          </div>
        </section>
      }

      <div class="actions">
        @if (det.debt.remaining.amountMinor > 0) {
          <button class="act" (click)="showPay.set(!showPay())">កត់ត្រាការសង</button>
          <button class="act act--accent" (click)="genKhqr()" [disabled]="khqrBusy()">
            {{ khqrBusy() ? 'កំពុង…' : 'ទារលុយ / KHQR' }}
          </button>
        }
      </div>

      @if (showPay()) {
        <section class="pay">
          <input class="field money" type="number" inputmode="decimal" [(ngModel)]="payAmount"
            [placeholder]="'ចំនួនទឹកប្រាក់ (' + det.debt.remaining.currency + ')'" />
          <button class="field-btn" (click)="pay(det)" [disabled]="payAmount <= 0 || payBusy()">បញ្ជាក់</button>
        </section>
      }
      @if (err()) { <p class="err">{{ err() }}</p> }

      @if (khqr(); as q) {
        <section class="qr">
          <img class="qr__img" [src]="'data:image/png;base64,' + q.pngBase64" alt="KHQR" />
          <div class="qr__amt money">{{ formatMoney(q.amount) }}</div>
          <div class="qr__who">ទារពី {{ q.personName }}</div>
          <button class="act act--accent" (click)="share(q)">ចែករំលែក</button>
        </section>
      }

      <h2 class="lbl">ប្រវត្តិការសង</h2>
      @if (det.payments.length === 0) {
        <p class="muted">មិនទាន់មានការសង។</p>
      } @else {
        <div class="list">
          @for (p of det.payments; track p.id) {
            <div class="prow hairline-b">
              <div>
                <div class="prow__amt money money--income">{{ formatMoney(p.amount) }}</div>
                <div class="prow__date">{{ p.paidAt | date:'d MMM y, HH:mm' }}</div>
              </div>
              @if (p.note) { <div class="prow__note">{{ p.note }}</div> }
            </div>
          }
        </div>
      }
    } @else {
      <p class="muted">កំពុងផ្ទុក…</p>
    }
  `,
  styles: [`
    :host { display:block; padding:var(--space-4); }
    /* 3-col grid (equal side columns) keeps the title truly centered even though
       the right side has two buttons and the left has one. */
    .dh { display:grid; grid-template-columns:1fr auto 1fr; align-items:center; margin-bottom:var(--space-3); }
    .dh__title { font-size:17px; font-weight:600; text-align:center; }
    .dh__icon {
      display:flex; align-items:center; justify-content:center; width:40px; height:40px;
      border:0.5px solid var(--hairline); border-radius:50%; background:var(--surface);
      color:var(--text); cursor:pointer; transition:background .15s ease, transform .12s ease;
    }
    .dh__icon:active { transform:scale(0.94); background:var(--bg); }
    .dh__icon--del { color:var(--danger); }
    .dh__icon:disabled { opacity:.4; }
    .dh__right { display:flex; gap:var(--space-2); justify-self:end; }

    /* Edit panel */
    .editp { margin-top:var(--space-3); display:flex; flex-direction:column; gap:var(--space-2); }
    .editp__seg { margin-bottom:var(--space-1); }
    .editp__l { font-size:12px; color:var(--text-muted); font-weight:500; margin-top:var(--space-1); }
    .editp__btns { display:flex; gap:var(--space-2); margin-top:var(--space-2); }
    .card { background:var(--surface); border-radius:var(--radius-lg); padding:var(--space-5); text-align:center; }
    .card__name { font-size:18px; font-weight:600; }
    .card__dir { color:var(--text-muted); font-size:12px; }
    .card__rem { font-size:32px; font-weight:600; margin:var(--space-2) 0; }
    .card__meta { color:var(--text-muted); font-size:12px; }
    .card__note { margin-top:var(--space-2); font-size:13px; }
    .actions { display:flex; gap:var(--space-2); margin:var(--space-4) 0; }
    .act { flex:1; padding:13px; border-radius:var(--radius-md); border:0.5px solid var(--hairline);
      background:var(--surface); color:var(--text); font-weight:500; cursor:pointer; font-family:var(--font-app); }
    .act--accent { background:var(--accent); color:var(--accent-text); border-color:transparent; }
    .pay { display:flex; gap:var(--space-2); margin-bottom:var(--space-3); }
    .field { flex:1; background:var(--surface); border:0.5px solid var(--hairline);
      border-radius:var(--radius-md); padding:12px; font-size:16px; font-family:var(--font-app); color:var(--text); }
    .field-btn { padding:0 var(--space-4); border:none; border-radius:var(--radius-md);
      background:var(--accent); color:var(--accent-text); font-weight:500; cursor:pointer; }
    .qr { background:var(--surface); border-radius:var(--radius-lg); padding:var(--space-5);
      text-align:center; margin-bottom:var(--space-4); }
    .qr__img { width:220px; max-width:80%; height:auto; }
    .qr__amt { font-size:24px; font-weight:600; }
    .qr__who { color:var(--text-muted); font-size:13px; margin-bottom:var(--space-3); }
    .lbl { font-size:13px; color:var(--text-muted); font-weight:500; margin:var(--space-4) 0 var(--space-2); }
    .muted { color:var(--text-muted); }
    .err { color:var(--danger); }
    .list { background:var(--surface); border-radius:var(--radius-md); overflow:hidden; }
    .prow { display:flex; align-items:center; justify-content:space-between;
      padding:var(--space-3) var(--space-4); }
    .prow:last-child { border-bottom:none; }
    .prow__amt { font-weight:500; }
    .prow__date { color:var(--text-muted); font-size:12px; }
    .prow__note { color:var(--text-muted); font-size:12px; }
  `],
})
export class DebtDetailComponent implements OnInit {
  private api = inject(ApiService);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private tg = inject(TelegramService);

  protected detail = signal<DebtDetail | null>(null);
  protected showPay = signal(false);
  protected payAmount = 0;
  protected payBusy = signal(false);
  protected khqr = signal<KhqrResult | null>(null);
  protected khqrBusy = signal(false);
  protected busy = signal(false);
  protected err = signal<string | null>(null);
  protected formatMoney = formatMoney;
  private id = 0;

  // Edit panel state
  protected showEdit = signal(false);
  protected editDir = signal<DebtDirection>('Receivable');
  protected editAmount = 0;
  protected editDue = '';
  protected editNote = '';

  ngOnInit(): void {
    this.id = Number(this.route.snapshot.paramMap.get('id'));
    this.load();
  }

  private load(): void {
    this.api.getDebt(this.id).subscribe((d) => this.detail.set(d));
  }
  back(): void {
    this.router.navigateByUrl('/debts');
  }

  openEdit(): void {
    const d = this.detail()?.debt;
    if (!d) return;
    this.editDir.set(d.direction);
    this.editAmount = d.principal.currency === 'USD' ? d.principal.amountMinor / 100 : d.principal.amountMinor;
    this.editDue = d.dueDate ? d.dueDate.slice(0, 10) : '';
    this.editNote = d.note || '';
    this.err.set(null);
    this.showEdit.set(true);
  }

  saveEdit(det: DebtDetail): void {
    if (this.editAmount <= 0 || this.busy()) return;
    this.busy.set(true);
    this.err.set(null);
    this.api.updateDebt(this.id, {
      direction: this.editDir(),
      principalMinor: toMinor(this.editAmount, det.debt.principal.currency),
      dueDate: this.editDue ? new Date(this.editDue).toISOString() : null,
      note: this.editNote.trim() || null,
    }).subscribe({
      next: (d) => { this.detail.set(d); this.showEdit.set(false); this.busy.set(false); this.tg.haptic(); },
      error: (e) => { this.busy.set(false); this.err.set(e?.error?.error || `រក្សាទុកមិនបាន (${e?.status ?? '?'})`); },
    });
  }

  remove(): void {
    if (this.busy()) return;
    if (!confirm('លុបបំណុលនេះ? ប្រវត្តិការសងនឹងបាត់ផងដែរ។')) return;
    this.busy.set(true);
    this.err.set(null);
    this.api.deleteDebt(this.id).subscribe({
      next: () => { this.tg.haptic(); this.router.navigateByUrl('/debts'); },
      error: (e) => { this.busy.set(false); this.err.set(e?.error?.error || `លុបមិនបាន (${e?.status ?? '?'})`); },
    });
  }

  pay(det: DebtDetail): void {
    if (this.payAmount <= 0) return;
    this.payBusy.set(true);
    this.err.set(null);
    this.api.recordPayment(this.id, {
      amountMinor: toMinor(this.payAmount, det.debt.remaining.currency),
      currency: det.debt.remaining.currency,
    }).subscribe({
      next: (d) => {
        this.detail.set(d);
        this.showPay.set(false);
        this.payAmount = 0;
        this.payBusy.set(false);
        this.tg.haptic();
      },
      error: (e) => {
        this.payBusy.set(false);
        this.err.set(e?.error?.error || 'កត់ត្រាមិនបាន');
      },
    });
  }

  genKhqr(): void {
    this.khqrBusy.set(true);
    this.err.set(null);
    this.api.generateKhqr(this.id).subscribe({
      next: (q) => {
        this.khqr.set(q);
        this.khqrBusy.set(false);
      },
      error: (e) => {
        this.khqrBusy.set(false);
        this.err.set(e?.error?.error || 'បង្កើត KHQR មិនបាន');
      },
    });
  }

  async share(q: KhqrResult): Promise<void> {
    const msg = `សូមជួយសងប្រាក់ ${formatMoney(q.amount)} តាម Bakong KHQR។ អរគុណ! 🙏`;
    try {
      const file = await this.pngToFile(q.pngBase64);
      const nav = navigator as Navigator & { canShare?: (d: unknown) => boolean };
      if (file && nav.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], text: msg });
        return;
      }
      if (navigator.share) {
        await navigator.share({ text: msg });
        return;
      }
    } catch {
      /* fall through to copy */
    }
    await navigator.clipboard?.writeText(msg);
  }

  private async pngToFile(b64: string): Promise<File | null> {
    try {
      const res = await fetch(`data:image/png;base64,${b64}`);
      const blob = await res.blob();
      return new File([blob], 'khqr.png', { type: 'image/png' });
    } catch {
      return null;
    }
  }
}
