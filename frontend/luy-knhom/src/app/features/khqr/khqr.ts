import { Component, inject, signal, ChangeDetectionStrategy, OnInit, OnDestroy, ChangeDetectorRef } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { Subscription, catchError, interval, of, switchMap, take } from 'rxjs';
import { ApiService } from '../../core/api.service';
import { AuthService } from '../../core/auth.service';
import { TelegramService } from '../../core/telegram.service';
import { PrefsService } from '../../core/prefs.service';
import { Currency, KhqrResult } from '../../core/models';
import { formatMoney, toMinor } from '../../core/money';
import { renderKhqrCardBlob } from '../../core/khqr-card-renderer';
import { PaymentSuccessComponent } from '../../core/payment-success.component';

/** Full page: /khqr — generate a Bakong KHQR to collect money (set an amount or open). */
@Component({
  selector: 'app-khqr',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, PaymentSuccessComponent],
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
          <input #amtInput class="amt__in money" type="number" inputmode="decimal"
            [step]="khqrCurrency() === 'KHR' ? 100 : 0.01"
            [max]="khqrCurrency() === 'KHR' ? 40000000 : 10000"
            [ngModel]="khqrAmount" (ngModelChange)="onAmountChange($event, amtInput)"
            placeholder="0" (blur)="onAmountBlur()" />
          <div class="amt__cur">
            <button [class.amt__cur--on]="khqrCurrency() === 'KHR'" (click)="setCurrency('KHR')">៛</button>
            <button [class.amt__cur--on]="khqrCurrency() === 'USD'" (click)="setCurrency('USD')">$</button>
          </div>
        </div>
      </div>

      <!-- Common amounts — one tap instead of typing. -->
      <div class="amt-chips">
        @for (a of quickAmounts(); track a) {
          <button class="amt-chip" type="button" [class.amt-chip--on]="khqrAmount === a" (click)="setQuickAmount(a)">
            {{ chipLabel(a) }}
          </button>
        }
      </div>

      @if (khqrErr()) { <p class="kq__err">{{ khqrErr() }}</p> }

      <div class="kq-acts">
        <button class="save" [class.save--sec]="khqr()" (click)="genKhqr()" [disabled]="khqrBusy() || khqrErr() !== null">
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

    <!-- Auto-confirm: shown the moment Bakong reports the QR paid. -->
    @if (paid()) {
      <app-payment-success [amountText]="paidAmountText()" (done)="onPaidDone()" />
    }
  `,
  styles: [`
    :host { 
      display: block; 
      padding: var(--space-4); 
      max-width: 480px; 
      margin: 0 auto; 
      width: 100%; 
      box-sizing: border-box;
    }
    .ah { 
      display: flex; 
      align-items: center; 
      justify-content: space-between; 
      margin-bottom: var(--space-4); 
    }
    .ah__title { 
      font-size: 18px; 
      font-weight: 700; 
      color: var(--text);
    }
    .ah__back {
      display: flex; 
      align-items: center; 
      justify-content: center; 
      width: 42px; 
      height: 42px;
      border: 1px solid var(--hairline); 
      background: var(--surface); 
      border-radius: 50%;
      color: var(--text); 
      cursor: pointer; 
      box-shadow: 0 2px 8px rgba(0,0,0,0.04);
      transition: background .2s ease, transform .15s ease, box-shadow .2s ease;
    }
    .ah__back:active { 
      transform: scale(0.92); 
      background: var(--bg); 
      box-shadow: none;
    }

    .kq__err { 
      color: var(--danger); 
      font-size: 13px; 
      font-weight: 500;
      margin: var(--space-2) 0 0; 
      text-align: center; 
      background: rgba(255, 69, 58, 0.08);
      padding: 8px 12px;
      border-radius: 8px;
    }

    /* Quick-amount chips under the input. */
    .amt-chips { display:flex; gap:var(--space-2); margin-top:var(--space-2); flex-wrap:wrap; }
    .amt-chip {
      flex:1; min-width:0; padding:9px 4px; border-radius:99px;
      border:0.5px solid var(--hairline); background:var(--surface); color:var(--text);
      font-size:13px; font-weight:500; font-variant-numeric:tabular-nums;
      cursor:pointer; font-family:var(--font-app); white-space:nowrap;
      transition:background .15s ease, color .15s ease, border-color .15s ease;
    }
    .amt-chip:active { transform:scale(0.97); }
    .amt-chip--on { border-color:var(--accent); color:var(--accent); font-weight:600; }

    /* Amount field — premium styling with big bold input and segmented currency picker */
    .amt { 
      margin-bottom: var(--space-3); 
    }
    .amt__lbl { 
      display: block; 
      font-size: 13px; 
      color: var(--text-muted); 
      font-weight: 600; 
      margin-bottom: var(--space-2); 
    }
    .amt__box {
      display: flex; 
      align-items: center; 
      gap: var(--space-3);
      background: var(--surface); 
      border: 1.5px solid var(--hairline);
      border-radius: 18px; 
      padding: 8px 8px 8px 18px;
      box-shadow: 0 4px 12px rgba(0,0,0,0.02);
      transition: border-color .2s ease, box-shadow .2s ease;
    }
    .amt__box:focus-within { 
      border-color: var(--accent); 
      box-shadow: 0 0 0 4px var(--accent-soft); 
    }
    .amt__in {
      flex: 1; 
      min-width: 0; 
      border: none; 
      background: none; 
      outline: none;
      font-size: 28px; 
      font-weight: 800; 
      color: var(--text); 
      font-family: var(--font-app);
      padding: 4px 0; 
      text-align: left;
    }
    .amt__cur { 
      display: flex; 
      flex-shrink: 0; 
      background: var(--bg); 
      border-radius: 12px; 
      padding: 3px; 
      gap: 3px; 
    }
    .amt__cur button {
      min-width: 44px; 
      height: 38px; 
      border: none; 
      background: transparent; 
      border-radius: 9px;
      font-size: 16px; 
      font-weight: 700; 
      color: var(--text-muted); 
      cursor: pointer; 
      font-family: var(--font-app);
      transition: background .2s ease, color .2s ease, box-shadow .2s ease;
    }
    .amt__cur button.amt__cur--on { 
      background: var(--surface); 
      color: var(--accent); 
      box-shadow: 0 2px 6px rgba(0,0,0,0.08); 
    }

    /* Actions buttons */
    .kq-acts { 
      display: flex; 
      gap: var(--space-2); 
      width: 100%; 
      margin-top: var(--space-4); 
    }
    .save, .share-btn {
      flex: 1; 
      height: 52px;
      border: none; 
      border-radius: 14px; 
      font-size: 15px; 
      font-weight: 700;
      cursor: pointer; 
      font-family: var(--font-app); 
      display: inline-flex;
      align-items: center;
      justify-content: center;
      transition: opacity .15s, transform .1s, background-color .2s;
    }
    .save {
      background: var(--accent); 
      color: var(--accent-text);
    }
    .save:active, .share-btn:active { 
      transform: scale(0.97); 
    }
    .save:disabled { 
      opacity: 0.4; 
      cursor: not-allowed; 
    }
    /* When QR exists, "Create New" transitions to outline button */
    .save--sec { 
      background: var(--surface); 
      color: var(--text); 
      border: 1.5px solid var(--hairline); 
    }
    
    .share-btn {
      background: #34c759; 
      color: white;
    }

    /* Compact download button */
    .kq-dl {
      flex: 0 0 52px; 
      height: 52px;
      display: flex; 
      align-items: center; 
      justify-content: center;
      padding: 0;
      border: 1.5px solid var(--hairline); 
      background: var(--surface);
      border-radius: 14px; 
      color: var(--text); 
      cursor: pointer;
      box-shadow: 0 2px 8px rgba(0,0,0,0.02);
      transition: background .15s, transform .1s, border-color .15s;
    }
    .kq-dl:active { 
      transform: scale(0.94); 
      background: var(--bg); 
    }
    .kq-dl:disabled { 
      opacity: 0.4; 
      cursor: not-allowed; 
    }

    /* Spinner */
    .qr-spinner {
      width: 40px; 
      height: 40px; 
      border-radius: 50%;
      border: 3.5px solid var(--hairline); 
      border-top-color: var(--accent);
      animation: qr-spin .7s linear infinite;
    }
    @keyframes qr-spin { to { transform: rotate(360deg); } }
    .khqr-card--live { 
      box-shadow: 0 15px 35px rgba(0,0,0,0.04); 
    }

    /* ---- Bakong KHQR card reference layout ---- */
    .khqr-card {
      width: clamp(190px, 64%, 250px);
      margin: 0 auto var(--space-4);
      aspect-ratio: 20 / 29;
      display: grid;
      grid-template-rows: 12.5% 1fr;
      overflow: hidden;
      border: 0;
      border-radius: 20px;
      background: #ffffff;
      box-shadow:
        0 24px 70px rgba(225, 35, 46, 0.12),
        0 12px 30px rgba(0, 0, 0, 0.08);
      transition: transform .3s ease;
    }
    .khqr-card:hover {
      transform: translateY(-2px);
    }
    .khqr-header {
      position: relative;
      display: grid;
      place-items: center;
      background: #e1232e;
    }
    .khqr-logo { 
      width: min(32%, 78px); 
      height: auto; 
      display: block; 
      object-fit: contain; 
    }
    .khqr-body {
      min-height: 0;
      display: grid;
      grid-template-rows: auto minmax(0, 1fr);
      gap: clamp(8px, 3%, 14px);
      padding: 7% 9% 9%;
    }
    .khqr-summary {
      display: grid; 
      justify-items: start; 
      gap: 4px;
      padding-bottom: 10px; 
      border-bottom: 1px dashed #cccccc; 
      color: #000000;
    }
    .khqr-summary span {
      max-width: 100%; 
      overflow: hidden; 
      color: #2c2c2c; 
      font-size: 13px; 
      font-weight: 600;
      text-overflow: ellipsis; 
      white-space: nowrap; 
      text-align: left;
    }
    .khqr-summary strong {
      font-size: 24px; 
      font-weight: 800; 
      line-height: 1.05; 
      text-align: left;
      font-variant-numeric: tabular-nums;
    }
    .qr-stage {
      position: relative; 
      min-height: 0; 
      display: grid; 
      place-items: center;
      padding: 3%; 
      border-radius: 16px; 
      background: #ffffff;
    }
    .qr-image { 
      width: 100%; 
      height: auto; 
      aspect-ratio: 1 / 1; 
      display: block; 
    }
    .qr-center-badge {
      position: absolute; 
      inset: 50% auto auto 50%; 
      width: 38px; 
      height: 38px;
      display: grid; 
      place-items: center; 
      transform: translate(-50%, -50%);
      border: 4px solid #ffffff; 
      border-radius: 50%; 
      background: #000000; 
      color: #ffffff;
      font-size: 18px; 
      font-weight: 800; 
      line-height: 1;
      box-shadow: 0 8px 18px rgba(0, 0, 0, 0.22); 
      pointer-events: none;
    }
    .qr-center-badge[data-currency="KHR"] { font-size: 17px; }
    .qr-center-badge[data-currency="USD"] { font-size: 18px; }

    /* Responsive scaling for extra small mobile viewports */
    @media (max-width: 360px) {
      :host {
        padding: var(--space-3);
      }
      .khqr-card {
        width: 82%;
        margin-bottom: var(--space-3);
      }
      .amt__in {
        font-size: 22px;
      }
      .save, .share-btn {
        height: 48px;
        font-size: 14px;
      }
      .kq-dl {
        flex: 0 0 48px;
        height: 48px;
      }
    }
  `],
})
export class KhqrComponent implements OnInit, OnDestroy {
  private api = inject(ApiService);
  private auth = inject(AuthService);
  private router = inject(Router);
  private tg = inject(TelegramService);
  private prefs = inject(PrefsService);
  private cdr = inject(ChangeDetectorRef);

  protected formatMoney = formatMoney;
  protected khqrAmount: number | null = null;
  protected khqrCurrency = signal<Currency>(this.prefs.currency());
  protected khqr = signal<KhqrResult | null>(null);
  protected khqrBusy = signal(false);
  protected khqrErr = signal<string | null>(null);
  /** Flipped by the status poll the moment Bakong reports the QR paid. */
  protected paid = signal(false);
  private poll?: Subscription;

  /**
   * Poll the invoice every 4s while its QR is on screen. The backend status
   * endpoint does an on-demand Bakong check + settles (records the income), so
   * this flips to the success overlay the moment the payer pays. Capped at
   * ~15 min and torn down on regenerate / leave.
   */
  private startPolling(invoiceId: number): void {
    this.poll?.unsubscribe();
    this.poll = interval(4000)
      .pipe(
        take(225),
        switchMap(() =>
          this.api.khqrStatus(invoiceId).pipe(
            catchError(() => of({ invoiceId, status: 'Pending' as const })),
          ),
        ),
      )
      .subscribe((s) => {
        if (s.status === 'Paid') {
          this.poll?.unsubscribe();
          this.paid.set(true);
          this.tg.haptic();
          this.cdr.markForCheck();
        } else if (s.status === 'Expired') {
          this.poll?.unsubscribe();
        }
      });
  }

  /** Amount line for the success overlay — blank for open-amount QRs (the payer typed it). */
  paidAmountText(): string {
    const q = this.khqr();
    return q && q.amount.amountMinor > 0 ? formatMoney(q.amount) : '';
  }

  /** Close the overlay and put up a fresh QR for the next payment. */
  onPaidDone(): void {
    this.paid.set(false);
    this.khqr.set(null);
    this.genKhqr();
  }

  ngOnDestroy(): void {
    this.poll?.unsubscribe();
  }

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
    // A typed amount doesn't carry meaning across currencies — clear it
    this.khqrAmount = null;
    this.khqrErr.set(null);
    this.khqr.set(null); // Clear the old QR code so it doesn't show mismatching currency symbols
    this.genKhqr();      // Fetch the new QR code for the selected currency immediately
  }

  /** Common collect amounts per currency — one tap instead of typing. */
  quickAmounts(): number[] {
    return this.khqrCurrency() === 'KHR' ? [1000, 5000, 10000, 20000] : [1, 5, 10, 20];
  }

  chipLabel(a: number): string {
    return this.khqrCurrency() === 'KHR' ? `${a.toLocaleString('en-US')}៛` : `$${a}`;
  }

  setQuickAmount(a: number): void {
    this.khqrAmount = a;
    this.khqrErr.set(null);
  }

  /** KHR QRs only make sense in 100-riel steps — round on blur so the input reflects
   * exactly what will be generated. */
  onAmountBlur(): void {
    if (this.khqrCurrency() === 'KHR' && this.khqrAmount) {
      this.khqrAmount = Math.round(this.khqrAmount / 100) * 100;
      this.checkLimits();
    }
  }

  onAmountChange(val: number | null, inputEl: HTMLInputElement): void {
    if (val !== null) {
      const cur = this.khqrCurrency();
      const maxLen = cur === 'USD' ? 6 : 8;
      
      // Limit text box to maxLen characters to prevent extremely large inputs
      const strVal = val.toString();
      if (strVal.length > maxLen) {
        const truncatedStr = strVal.slice(0, maxLen);
        val = Number(truncatedStr);
        inputEl.value = truncatedStr; // Forcefully keep the native input element value truncated
      }
    }
    
    this.khqrAmount = val;
    this.checkLimits();
  }

  private checkLimits(): boolean {
    const cur = this.khqrCurrency();
    const amt = Number(this.khqrAmount) || 0;
    
    if (amt > 0) {
      const minor = toMinor(amt, cur);
      if (cur === 'KHR' && minor > KhqrComponent.MAX_KHR) {
        this.khqrErr.set('ចំនួនធំជាងកំណត់ — អតិបរមា 40,000,000៛');
        return false;
      }
      if (cur === 'USD' && minor > KhqrComponent.MAX_USD_CENTS) {
        this.khqrErr.set('ចំនួនធំជាងកំណត់ — អតិបរមា $10,000');
        return false;
      }
      if (cur === 'KHR' && minor < 100) {
        this.khqrErr.set('ចំនួនតូចជាងកំណត់ — តិចបំផុត 100៛');
        return false;
      }
      if (cur === 'USD' && minor < 1) {
        this.khqrErr.set('ចំនួនតូចជាងកំណត់ — តិចបំផុត $0.01');
        return false;
      }
    }
    
    this.khqrErr.set(null);
    return true;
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

    if (!this.checkLimits()) return;

    this.khqrBusy.set(true);
    this.khqrErr.set(null);
    this.api.createKhqr(minor, this.khqrCurrency()).subscribe({
      next: (q) => {
        this.khqr.set(q);
        this.khqrBusy.set(false);
        this.tg.haptic();
        this.startPolling(q.invoiceId);   // auto-confirm: watch for the payment
      },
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
