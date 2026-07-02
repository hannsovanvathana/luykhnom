import { Component, inject, signal, ChangeDetectionStrategy, OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { ApiService } from '../../core/api.service';
import { AuthService } from '../../core/auth.service';
import { TelegramService } from '../../core/telegram.service';
import { PrefsService } from '../../core/prefs.service';
import { Currency, KhqrResult } from '../../core/models';
import { formatMoney, toMinor } from '../../core/money';
import { renderKhqrCardBlob } from '../../core/khqr-card-renderer';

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

    <!-- Live preview card: always visible; amount/currency update as you type.
         The page auto-generates on load, so the QR stage only shows a spinner
         for the brief moment before the first invoice comes back. -->
    <div class="khqr-card" [class.khqr-card--live]="!khqr()">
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
            <span class="qr-spinner" aria-label="loading"></span>
          }
        </div>
      </div>
    </div>

    <div class="kq">
      <div class="amt">
        <span class="amt__lbl">ចំនួនទឹកប្រាក់</span>
        <div class="amt__box">
          <input class="amt__in money" type="number" inputmode="decimal"
            [step]="khqrCurrency() === 'KHR' ? 100 : 0.01"
            [(ngModel)]="khqrAmount" placeholder="0" (blur)="onAmountBlur()" />
          <div class="amt__cur">
            <button [class.amt__cur--on]="khqrCurrency() === 'KHR'" (click)="setCurrency('KHR')">៛</button>
            <button [class.amt__cur--on]="khqrCurrency() === 'USD'" (click)="setCurrency('USD')">$</button>
          </div>
        </div>
      </div>

      @if (khqrErr()) { <p class="kq__err">{{ khqrErr() }}</p> }

      <div class="kq-acts">
        <button class="save" [class.save--sec]="khqr()" (click)="genKhqr()" [disabled]="khqrBusy()">
          {{ khqrBusy() ? 'កំពុង​បង្កើត…' : (khqr() ? 'បង្កើត​ថ្មី' : 'បង្កើត KHQR') }}
        </button>
        @if (khqr()) {
          <button class="share-btn" (click)="shareKhqr()">ចែករំលែក</button>
          <button class="kq-dl" type="button" (click)="downloadKhqr()" [disabled]="khqrBusy()" aria-label="ទាញយករូបភាព" title="ទាញយករូបភាព">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" width="20" height="20"><path d="M12 3v12"/><path d="M7 10l5 5 5-5"/><path d="M5 21h14"/></svg>
          </button>
        }
      </div>
    </div>
  `,
  styles: [`
    :host { display:block; padding:var(--space-4); max-width:480px; margin:0 auto; width:100%; }
    .ah { display:flex; align-items:center; justify-content:space-between; margin-bottom:var(--space-3); }
    .ah__title { font-size:17px; font-weight:600; }
    .ah__back {
      display:flex; align-items:center; justify-content:center; width:40px; height:40px;
      border:0.5px solid var(--hairline); background:var(--surface); border-radius:50%;
      color:var(--text); cursor:pointer; transition:background .15s ease, transform .12s ease;
    }
    .ah__back:active { transform:scale(0.94); background:var(--bg); }

    .kq__err { color:var(--danger); font-size:13px; margin:var(--space-2) 0 0; text-align:center; }

    /* Amount field — one clean rounded box with an inline currency segmented toggle. */
    .amt { margin-bottom:var(--space-2); }
    .amt__lbl { display:block; font-size:12.5px; color:var(--text-muted); font-weight:500; margin-bottom:var(--space-2); }
    .amt__box {
      display:flex; align-items:center; gap:var(--space-2);
      background:var(--surface); border:0.5px solid var(--hairline);
      border-radius:16px; padding:6px 6px 6px 16px;
      transition:border-color .15s ease, box-shadow .15s ease;
    }
    .amt__box:focus-within { border-color:var(--accent); box-shadow:0 0 0 3px var(--accent-soft); }
    .amt__in {
      flex:1; min-width:0; border:none; background:none; outline:none;
      font-size:26px; font-weight:700; color:var(--text); font-family:var(--font-app);
      padding:8px 0; text-align:left;
    }
    .amt__cur { display:flex; flex-shrink:0; background:var(--bg); border-radius:12px; padding:3px; gap:2px; }
    .amt__cur button {
      min-width:46px; height:40px; border:none; background:transparent; border-radius:9px;
      font-size:18px; font-weight:600; color:var(--text-muted); cursor:pointer; font-family:var(--font-app);
      transition:background .15s ease, color .15s ease;
    }
    .amt__cur button.amt__cur--on { background:var(--surface); color:var(--accent); box-shadow:0 1px 3px rgba(0,0,0,.1); }

    .kq-acts { display:flex; gap:var(--space-2); width:100%; margin-top:var(--space-4); }
    .save {
      flex:1; background:var(--accent); color:var(--accent-text);
      border:none; border-radius:var(--radius-md); padding:15px; font-size:15px; font-weight:600;
      cursor:pointer; font-family:var(--font-app); transition:opacity .15s, transform .12s;
    }
    .save:active { transform:scale(0.98); }
    .save:disabled { opacity:0.45; cursor:not-allowed; }
    /* After a QR exists, "regenerate" steps back to a secondary look so Share is the clear CTA. */
    .save--sec { background:var(--surface); color:var(--text); border:0.5px solid var(--hairline); }
    .share-btn {
      flex:1; background:var(--accent); color:var(--accent-text);
      border:none; border-radius:var(--radius-md); padding:15px; font-size:15px; font-weight:600;
      cursor:pointer; font-family:var(--font-app); transition:transform .12s;
    }
    .share-btn:active { transform:scale(0.98); }

    /* Compact icon button to save the high-res KHQR card image. */
    .kq-dl {
      flex:0 0 auto; display:flex; align-items:center; justify-content:center;
      width:52px; align-self:stretch; padding:0;
      border:0.5px solid var(--hairline); background:var(--surface);
      border-radius:var(--radius-md); color:var(--text); cursor:pointer;
      transition:background .15s ease, transform .12s ease;
    }
    .kq-dl:active { transform:scale(0.94); background:var(--bg); }
    .kq-dl:disabled { opacity:0.45; cursor:not-allowed; }

    /* Spinner shown briefly in the QR stage while the first invoice loads. */
    .qr-spinner {
      width:36px; height:36px; border-radius:50%;
      border:3px solid var(--hairline); border-top-color:var(--accent);
      animation:qr-spin .7s linear infinite;
    }
    @keyframes qr-spin { to { transform:rotate(360deg); } }
    .khqr-card--live { box-shadow:0 10px 30px rgba(0,0,0,0.06); }

    /* ---- Bakong KHQR card reference layout (matches debt-detail's card) ---- */
    .khqr-card {
      width: clamp(170px, 56%, 210px);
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
      max-width: 100%; overflow: hidden; color: #1d1d1d; font-size: 14px; font-weight: 500;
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
    .qr-image { width: 100%; height: auto; aspect-ratio: 1 / 1; display: block; }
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
    if (this.khqrCurrency() === c) return; // already selected — do nothing
    this.khqrCurrency.set(c);
    // A typed amount doesn't carry meaning across currencies (100 ≠ 100$) — clear it
    // rather than silently reinterpreting the same number as a different amount.
    this.khqrAmount = null;
    this.khqrErr.set(null);
    // NOTE: do NOT regenerate here. Hitting the backend on every currency tap made
    // the QR "refresh" on each click. The selection just updates; the QR regenerates
    // when the user presses បង្កើត/បង្កើតថ្មី.
  }

  /** KHR QRs only make sense in 100-riel steps — round on blur so the input reflects
   * exactly what will be generated. */
  onAmountBlur(): void {
    if (this.khqrCurrency() === 'KHR' && this.khqrAmount) {
      this.khqrAmount = Math.round(this.khqrAmount / 100) * 100;
    }
  }

  back(): void {
    this.router.navigateByUrl('/home');
  }

  resetKhqr(): void { this.khqr.set(null); this.khqrErr.set(null); }

  /** Per-QR amount limits (matches the backend's validation in KhqrService). */
  private static readonly MAX_KHR = 40_000_000;      // 40,000,000៛
  private static readonly MAX_USD_CENTS = 1_000_000; // $10,000

  genKhqr(): void {
    if (this.khqrBusy()) return;
    const cur = this.khqrCurrency();
    let amt = Number(this.khqrAmount) || 0;
    if (cur === 'KHR' && amt > 0) {
      amt = Math.round(amt / 100) * 100;
      this.khqrAmount = amt;
    }
    const minor = amt > 0 ? toMinor(amt, cur) : 0;

    // Instant client-side limit check — same rule as the backend, but no round trip.
    if (cur === 'KHR' && minor > KhqrComponent.MAX_KHR) {
      this.khqrErr.set('ចំនួន​ធំ​ជាង​កំណត់ — អតិបរមា 40,000,000៛');
      return;
    }
    if (cur === 'USD' && minor > KhqrComponent.MAX_USD_CENTS) {
      this.khqrErr.set('ចំនួន​ធំ​ជាង​កំណត់ — អតិបរមា $10,000');
      return;
    }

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
   * high-resolution image — drawn natively on canvas, not a screenshot of the
   * on-screen card — so it looks sharp instead of blurry once shared. */
  async shareKhqr(): Promise<void> {
    const q = this.khqr();
    if (!q) return;
    const amountText = q.amount.amountMinor > 0 ? formatMoney(q.amount) : '';
    const msg = `សូម​ទូទាត់${amountText ? ' ' + amountText : ''} តាម Bakong KHQR។ អរគុណ!`;

    try {
      const blob = await renderKhqrCardBlob({
        merchantName: this.merchantName(),
        amountText: this.cardAmountText(),
        currencySymbol: q.amount.currency === 'USD' ? '$' : '៛',
        qrPngBase64: q.pngBase64,
      });
      if (blob) {
        const file = new File([blob], 'khqr-card.png', { type: 'image/png' });
        const nav = navigator as Navigator & { canShare?: (d: unknown) => boolean };
        if (nav.canShare?.({ files: [file] })) {
          await navigator.share({ files: [file], text: msg });
          return;
        }
      }
    } catch { /* fall through to the raw-QR share below */ }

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

  /** Save the styled KHQR card as a high-resolution PNG to the user's device.
   * Uses the same native-canvas renderer as sharing, so the downloaded file is the
   * crisp 1000×1450 card — not a blurry screenshot. Falls back to the raw QR PNG. */
  async downloadKhqr(): Promise<void> {
    const q = this.khqr();
    if (this.khqrBusy() || !q) return;
    try {
      const blob = await renderKhqrCardBlob({
        merchantName: this.merchantName(),
        amountText: this.cardAmountText(),
        currencySymbol: q.amount.currency === 'USD' ? '$' : '៛',
        qrPngBase64: q.pngBase64,
      });
      if (blob) {
        this.triggerDownload(URL.createObjectURL(blob), `KHQR-${this.merchantName()}.png`, true);
        this.tg.haptic();
        return;
      }
    } catch { /* fall through to the raw-QR download below */ }
    // Fallback: at least save the bare QR PNG the backend returned.
    this.triggerDownload(`data:image/png;base64,${q.pngBase64}`, 'khqr.png', false);
  }

  private triggerDownload(url: string, filename: string, revoke: boolean): void {
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    if (revoke) URL.revokeObjectURL(url);
  }

  private async pngToFile(b64: string): Promise<File | null> {
    try {
      const res = await fetch(`data:image/png;base64,${b64}`);
      const blob = await res.blob();
      return new File([blob], 'khqr.png', { type: 'image/png' });
    } catch { return null; }
  }
}
