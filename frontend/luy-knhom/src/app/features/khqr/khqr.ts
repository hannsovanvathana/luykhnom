import { Component, inject, signal, ChangeDetectionStrategy } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { ApiService } from '../../core/api.service';
import { TelegramService } from '../../core/telegram.service';
import { PrefsService } from '../../core/prefs.service';
import { Currency, KhqrResult } from '../../core/models';
import { formatMoney, toMinor } from '../../core/money';

/** Full page: /khqr — generate a Bakong KHQR to collect money (set an amount or open). */
@Component({
  selector: 'app-khqr',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule],
  template: `
    <header class="ah">
      <button class="ah__back" (click)="back()" aria-label="back">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" width="20" height="20"><polyline points="15 18 9 12 15 6"/></svg>
      </button>
      <h1 class="ah__title">ទទួលប្រាក់ (KHQR)</h1>
      <span style="width:40px"></span>
    </header>

    @if (!khqr()) {
      <div class="kq">
        <p class="kq__lbl">ចំនួនទឹកប្រាក់</p>
        <div class="kq__row">
          <input class="field kq__in money" type="number" inputmode="decimal" [(ngModel)]="khqrAmount" placeholder="0" />
          <div class="seg kq__cur">
            <button class="seg__b" [class.seg__b--on]="khqrCurrency() === 'KHR'" (click)="khqrCurrency.set('KHR')">៛</button>
            <button class="seg__b" [class.seg__b--on]="khqrCurrency() === 'USD'" (click)="khqrCurrency.set('USD')">$</button>
          </div>
        </div>
        <p class="kq__hint">ទុក​ទទេ = អ្នក​បង់​ប្រាក់​វាយ​ចំនួន​ខ្លួន​ឯង (QR បើក)។</p>
        @if (khqrErr()) { <p class="kq__err">{{ khqrErr() }}</p> }
        <button class="save" (click)="genKhqr()" [disabled]="khqrBusy()">
          {{ khqrBusy() ? 'កំពុង​បង្កើត…' : 'បង្កើត KHQR' }}
        </button>
      </div>
    } @else {
      <div class="kq-res">
        <div class="kq-res__card">
          <img class="kq-res__img" [src]="'data:image/png;base64,' + khqr()!.pngBase64" alt="KHQR" />
        </div>
        <div class="kq-res__amt money">
          {{ khqr()!.amount.amountMinor > 0 ? formatMoney(khqr()!.amount) : 'ចំនួន​បើក' }}
        </div>
        <div class="kq-res__who">{{ khqr()!.personName }}</div>
        <div class="kq-res__acts">
          <button class="btn btn--ghost" (click)="resetKhqr()">បង្កើត​ថ្មី</button>
          <button class="btn btn--primary" (click)="shareKhqr()">ចែករំលែក</button>
        </div>
      </div>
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

    .kq__lbl { font-size:13px; color:var(--text-muted); font-weight:500; margin:0 0 var(--space-2); }
    .kq__row { display:flex; gap:var(--space-2); align-items:stretch; }
    .kq__in { flex:1; min-width:0; font-size:22px; font-weight:600; text-align:left; }
    .kq__cur { flex:0 0 96px; }
    .kq__hint { font-size:12px; color:var(--text-muted); line-height:1.6; margin:var(--space-2) 0 var(--space-3); }
    .kq__err { color:var(--danger); font-size:13px; margin:0 0 var(--space-2); }

    .save {
      width:100%; margin-top:var(--space-2); background:var(--accent); color:var(--accent-text);
      border:none; border-radius:var(--radius-md); padding:15px; font-size:15px; font-weight:600;
      cursor:pointer; font-family:var(--font-app); transition:opacity 0.15s;
    }
    .save:disabled { opacity:0.45; cursor:not-allowed; }

    .kq-res { display:flex; flex-direction:column; align-items:center; }
    .kq-res__card { background:#fff; border:0.5px solid var(--hairline); border-radius:var(--radius-lg); padding:var(--space-4); margin-bottom:var(--space-3); }
    .kq-res__img { width:220px; max-width:70vw; height:auto; display:block; }
    .kq-res__amt { font-size:24px; font-weight:700; }
    .kq-res__who { font-size:13px; color:var(--text-muted); margin-bottom:var(--space-4); }
    .kq-res__acts { display:flex; gap:var(--space-3); width:100%; }
    .kq-res__acts .btn { flex:1; }
  `],
})
export class KhqrComponent {
  private api = inject(ApiService);
  private router = inject(Router);
  private tg = inject(TelegramService);
  private prefs = inject(PrefsService);

  protected formatMoney = formatMoney;
  protected khqrAmount: number | null = null;
  protected khqrCurrency = signal<Currency>(this.prefs.currency());
  protected khqr = signal<KhqrResult | null>(null);
  protected khqrBusy = signal(false);
  protected khqrErr = signal<string | null>(null);

  back(): void {
    this.router.navigateByUrl('/home');
  }

  resetKhqr(): void { this.khqr.set(null); this.khqrErr.set(null); }

  genKhqr(): void {
    if (this.khqrBusy()) return;
    const amt = Number(this.khqrAmount) || 0;
    const minor = amt > 0 ? toMinor(amt, this.khqrCurrency()) : 0;
    this.khqrBusy.set(true);
    this.khqrErr.set(null);
    this.api.createKhqr(minor, this.khqrCurrency()).subscribe({
      next: (q) => { this.khqr.set(q); this.khqrBusy.set(false); this.tg.haptic(); },
      error: (e) => {
        this.khqrBusy.set(false);
        const status = e?.status ?? 0;
        if (status === 400 && /bakong/i.test(e?.error?.error ?? '')) {
          this.khqrErr.set('សូម​កំណត់​គណនី Bakong នៅ​ក្នុង​កំណត់​ជា​មុន​សិន');
        } else if (status === 404) {
          this.khqrErr.set('មុខងារ​នេះ​មិន​ទាន់​មាន​នៅ​ម៉ាស៊ីន​មេ — សូម restart backend');
        } else {
          this.khqrErr.set(e?.error?.error || `បង្កើត KHQR មិន​បាន (${status})`);
        }
      },
    });
  }

  async shareKhqr(): Promise<void> {
    const q = this.khqr();
    if (!q) return;
    const amountText = q.amount.amountMinor > 0 ? formatMoney(q.amount) : '';
    const msg = `សូម​ទូទាត់${amountText ? ' ' + amountText : ''} តាម Bakong KHQR។ អរគុណ!`;
    try {
      const file = await this.pngToFile(q.pngBase64);
      const nav = navigator as Navigator & { canShare?: (d: unknown) => boolean };
      if (file && nav.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], text: msg });
        return;
      }
      if (navigator.share) { await navigator.share({ text: msg }); return; }
    } catch { /* fall through to copy */ }
    if (navigator.clipboard) {
      await navigator.clipboard.writeText(msg);
      this.tg.alert('បាន​ចម្លង​សារ');
    }
  }

  private async pngToFile(b64: string): Promise<File | null> {
    try {
      const res = await fetch(`data:image/png;base64,${b64}`);
      const blob = await res.blob();
      return new File([blob], 'khqr.png', { type: 'image/png' });
    } catch { return null; }
  }
}
