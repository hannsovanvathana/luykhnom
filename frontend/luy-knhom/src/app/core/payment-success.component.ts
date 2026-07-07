import { Component, ChangeDetectionStrategy, input, output } from '@angular/core';

/**
 * Minimal payment-received overlay, shared by the KHQR page and debt detail.
 * One quiet card: a stroke-drawn checkmark, the amount, one button — replaces
 * the old confetti-canvas celebration, which was heavy and visually noisy.
 */
@Component({
  selector: 'app-payment-success',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="ps" (click)="done.emit()">
      <div class="ps__card" (click)="$event.stopPropagation()">
        <div class="ps__badge">
          <svg viewBox="0 0 52 52" width="30" height="30" fill="none" stroke="currentColor"
               stroke-width="5" stroke-linecap="round" stroke-linejoin="round">
            <path class="ps__check" d="M14 27 L22 35 L39 17" />
          </svg>
        </div>
        <h3 class="ps__title">បានទទួលប្រាក់</h3>
        @if (amountText()) {
          <div class="ps__amount money">{{ amountText() }}</div>
        }
        <button class="ps__btn" type="button" (click)="done.emit()">រួចរាល់</button>
      </div>
    </div>
  `,
  styles: [`
    .ps {
      position: fixed; inset: 0; z-index: 300;
      display: flex; align-items: center; justify-content: center;
      background: rgba(0, 0, 0, 0.45); padding: 28px;
      animation: ps-fade .2s ease-out;
    }
    .ps__card {
      width: min(320px, 100%); background: var(--surface); border-radius: 20px;
      padding: 28px 24px 20px; text-align: center;
      animation: ps-rise .25s var(--ease-out, ease-out);
    }
    .ps__badge {
      width: 64px; height: 64px; margin: 0 auto var(--space-3); border-radius: 50%;
      display: flex; align-items: center; justify-content: center;
      background: var(--success-soft); color: var(--success);
    }
    /* Checkmark draws itself once the card has landed. */
    .ps__check {
      stroke-dasharray: 48; stroke-dashoffset: 48;
      animation: ps-draw .35s ease-out .15s forwards;
    }
    .ps__title { font-size: 16px; font-weight: 600; margin: 0 0 var(--space-1); }
    .ps__amount {
      font-size: 26px; font-weight: 700; color: var(--success);
      font-variant-numeric: tabular-nums; margin-bottom: var(--space-4);
    }
    .ps__btn {
      width: 100%; border: none; border-radius: var(--radius-md); padding: 13px;
      background: var(--accent); color: var(--accent-text);
      font-size: 15px; font-weight: 600; cursor: pointer; font-family: var(--font-app);
      transition: transform .12s;
    }
    .ps__btn:active { transform: scale(0.98); }

    @keyframes ps-fade { from { opacity: 0; } }
    @keyframes ps-rise { from { opacity: 0; transform: translateY(14px) scale(0.97); } }
    @keyframes ps-draw { to { stroke-dashoffset: 0; } }
  `],
})
export class PaymentSuccessComponent {
  /** Formatted amount ("10,000៛"); empty string hides the amount line. */
  amountText = input<string>('');
  done = output<void>();
}
