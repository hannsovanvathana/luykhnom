import { Component, inject, signal, ChangeDetectionStrategy, OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { ApiService } from '../../core/api.service';
import { AuthService } from '../../core/auth.service';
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

    <!-- Live preview card: always visible; amount/currency update as you type,
         the QR area shows a placeholder until you tap "បង្កើត". -->
    <div class="khqr-card" [class.khqr-card--live]="!khqr()" id="khqr-card-capture">
      <div class="khqr-header">
        <img class="khqr-logo" src="/assets/KHQR_Logo_White.png" alt="KHQR" />
      </div>
      <div class="khqr-body">
        <div class="khqr-summary">
          <span>{{ merchantName() }}</span>
          <strong>{{ cardAmountText() }}</strong>
        </div>
        <div class="qr-stage">
          @if (khqr(); as q) {
            <img class="qr-image" [src]="'data:image/png;base64,' + q.pngBase64" alt="Generated KHQR" />
            <div class="qr-center-badge" [attr.data-currency]="q.amount.currency">
              {{ q.amount.currency === 'USD' ? '$' : '៛' }}
            </div>
          } @else {
            <div class="qr-placeholder">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" width="46" height="46"><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><path d="M14 14h3v3"/><path d="M21 14v7h-7"/></svg>
              <span>QR នឹងបង្ហាញ​ពេល​ចុច «បង្កើត»</span>
            </div>
          }
        </div>
      </div>
    </div>

    <div class="kq">
      <p class="kq__lbl">ចំនួនទឹកប្រាក់</p>
      <div class="kq__row">
        <input class="field kq__in money" type="number" inputmode="decimal" [(ngModel)]="khqrAmount" placeholder="0" />
        <div class="seg kq__cur">
          <button class="seg__b" [class.seg__b--on]="khqrCurrency() === 'KHR'" (click)="setCurrency('KHR')">៛</button>
          <button class="seg__b" [class.seg__b--on]="khqrCurrency() === 'USD'" (click)="setCurrency('USD')">$</button>
        </div>
      </div>
      <p class="kq__hint">ទុក​ទទេ = អ្នក​បង់​ប្រាក់​វាយ​ចំនួន​ខ្លួន​ឯង (QR បើក)។</p>
      @if (khqrErr()) { <p class="kq__err">{{ khqrErr() }}</p> }
      
      <div class="kq-res__acts">
        <button class="save" style="flex: 1; margin-top: 0;" (click)="genKhqr()" [disabled]="khqrBusy()">
          {{ khqrBusy() ? 'កំពុង​បង្កើត…' : (khqr() ? 'បង្កើតថ្មី' : 'បង្កើត KHQR') }}
        </button>
        @if (khqr()) {
          <button class="btn btn--primary" style="flex: 1; margin-top: 0; padding: 15px;" (click)="shareKhqr()">ចែករំលែក</button>
        }
      </div>
    </div>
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

    .kq-res__acts { display:flex; gap:var(--space-3); width:100%; margin-top:var(--space-4); }
    .kq-res__acts .btn { flex:1; }

    /* Placeholder shown inside the card's QR stage before generating. */
    .qr-placeholder {
      display:flex; flex-direction:column; align-items:center; justify-content:center; gap:8px;
      width:100%; height:100%; min-height:120px; padding:10%;
      border:1.5px dashed #d0d0d0; border-radius:12px; color:#b0b0b0; text-align:center;
    }
    .qr-placeholder span { font-size:10px; font-weight:500; line-height:1.5; }
    .khqr-card--live { box-shadow:0 10px 30px rgba(0,0,0,0.06); }

    /* ---- Bakong KHQR card reference layout (matches debt-detail's card) ---- */
    .khqr-card {
      width: clamp(220px, 72%, 270px);
      margin: 0 auto var(--space-3);
      aspect-ratio: 20 / 29;
      display: grid;
      grid-template-rows: 12.5% 1fr;
      overflow: hidden;
      border: 0;
      border-radius: 16px;
      background: #ffffff;
      box-shadow:
        0 22px 60px rgba(225, 35, 46, 0.09),
        0 10px 26px rgba(0, 0, 0, 0.07);
    }
    .khqr-header {
      position: relative;
      display: grid;
      place-items: center;
      background: #e1232e;
    }
    .khqr-logo { width: min(30%, 74px); height: auto; display: block; object-fit: contain; }
    .khqr-body {
      min-height: 0;
      display: grid;
      grid-template-rows: auto minmax(0, 1fr);
      gap: clamp(7px, 2.4%, 12px);
      padding: 6.5% 8.5% 8%;
    }
    .khqr-summary {
      display: grid; justify-items: start; gap: 3px;
      padding-bottom: 8px; border-bottom: 1px dashed #b8b8b8; color: #000000;
    }
    .khqr-summary span {
      max-width: 100%; overflow: hidden; color: #1d1d1d; font-size: 10px; font-weight: 500;
      text-overflow: ellipsis; white-space: nowrap; text-align: left;
    }
    .khqr-summary strong {
      font-size: 22px; font-weight: 700; line-height: 1.05; text-align: left;
      font-variant-numeric: tabular-nums;
    }
    .qr-stage {
      position: relative; min-height: 0; display: grid; place-items: center;
      padding: 2%; border-radius: 14px; background: #ffffff;
    }
    .qr-image { width: 100%; height: auto; display: block; }
    .qr-center-badge {
      position: absolute; inset: 50% auto auto 50%; width: 38px; height: 38px;
      display: grid; place-items: center; transform: translate(-50%, -50%);
      border: 4px solid #ffffff; border-radius: 50%; background: #000000; color: #ffffff;
      font-size: 18px; font-weight: 700; line-height: 1;
      box-shadow: 0 8px 18px rgba(0, 0, 0, 0.18); pointer-events: none;
    }
    .qr-center-badge[data-currency="KHR"] { font-size: 17px; }
    .qr-center-badge[data-currency="USD"] { font-size: 18px; }
  `],
})
export class KhqrComponent implements OnInit {
  private api = inject(ApiService);
  private auth = inject(AuthService);
  private router = inject(Router);
  private tg = inject(TelegramService);
  private prefs = inject(PrefsService);

  protected formatMoney = formatMoney;
  protected khqrAmount: number | null = null;
  protected khqrCurrency = signal<Currency>(this.prefs.currency());
  protected khqr = signal<KhqrResult | null>(null);
  protected khqrBusy = signal(false);
  protected khqrErr = signal<string | null>(null);

  /** Name shown on the card — the generated invoice's name, else the logged-in user. */
  merchantName(): string {
    return this.khqr()?.personName || this.auth.user()?.displayName || 'លុយខ្ញុំ';
  }

  /** Amount on the card — the live-typed value while editing, the real value once generated. */
  cardAmountText(): string {
    const q = this.khqr();
    if (q) return formatMoney(q.amount);
    const amt = Number(this.khqrAmount) || 0;
    return formatMoney({ amountMinor: toMinor(amt, this.khqrCurrency()), currency: this.khqrCurrency() });
  }

  ngOnInit(): void {
    // Auto generate the default (open amount) KHQR immediately on load.
    this.genKhqr();
  }

  setCurrency(c: Currency): void {
    this.khqrCurrency.set(c);
    this.genKhqr(); // Regenerate immediately when currency is switched
  }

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

  /** Share the actual styled KHQR card (red header, name, amount, QR, badge) as one
   * image — not just the bare QR — so it looks exactly like what's on screen. */
  async shareKhqr(): Promise<void> {
    const q = this.khqr();
    if (!q) return;
    const amountText = q.amount.amountMinor > 0 ? formatMoney(q.amount) : '';
    const msg = `សូម​ទូទាត់${amountText ? ' ' + amountText : ''} តាម Bakong KHQR។ អរគុណ!`;

    const cardEl = document.getElementById('khqr-card-capture');
    if (cardEl) {
      try {
        const html2canvas = (await import('html2canvas')).default;
        const canvas = await html2canvas(cardEl, { backgroundColor: '#ffffff', scale: 2 });
        const blob: Blob | null = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
        if (blob) {
          const file = new File([blob], 'khqr-card.png', { type: 'image/png' });
          const nav = navigator as Navigator & { canShare?: (d: unknown) => boolean };
          if (nav.canShare?.({ files: [file] })) {
            await navigator.share({ files: [file], text: msg });
            return;
          }
        }
      } catch { /* fall through to the raw-QR share below */ }
    }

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
