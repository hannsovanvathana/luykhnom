import { Component, EventEmitter, Input, Output, computed, inject, signal, ChangeDetectionStrategy } from '@angular/core';
import { PrefsService } from '../../core/prefs.service';
import { TelegramService } from '../../core/telegram.service';

/**
 * Numeric PIN keypad used for two flows:
 *  - mode="unlock" (default): the app-lock gate. Verifies against the stored PIN.
 *  - mode="set": capture a new PIN (enter, then confirm) and emit (done).
 * Replaces the old native prompt()/confirm(), which are unreliable/blocked inside
 * Telegram webviews.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'app-pin-lock',
  template: `
    <div class="pin-overlay">
      @if (mode === 'set') {
        <button class="pin-close" (click)="cancel.emit()" aria-label="close">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" width="18" height="18"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
        </button>
      }

      <div class="pin-card" [class.pin-card--shake]="shaking()">
        <div class="pin-icon">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" width="22" height="22"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0110 0v4"/></svg>
        </div>

        <h1 class="pin-title">{{ title() }}</h1>
        <p class="pin-msg" [class.pin-msg--error]="!!error()">{{ error() || hint() || ' ' }}</p>

        <div class="dots" aria-hidden="true">
          @for (i of [0,1,2,3]; track i) {
            <span class="dot" [class.dot--filled]="entered().length > i"></span>
          }
        </div>

        <div class="keypad">
          @for (n of digits; track n) {
            <button class="key" (click)="press(n)">{{ n }}</button>
          }
          <span class="key key--blank" aria-hidden="true"></span>
          <button class="key" (click)="press('0')">0</button>
          <button class="key key--ghost" (click)="backspace()" aria-label="ដកមួយខ្ទង់">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" width="22" height="22"><path d="M21 5H8L2 12l6 7h13a2 2 0 002-2V7a2 2 0 00-2-2z"/><line x1="18" y1="9" x2="12" y2="15"/><line x1="12" y1="9" x2="18" y2="15"/></svg>
          </button>
        </div>
      </div>
    </div>
  `,
  styles: [`
    :host { display:contents; }

    .pin-overlay {
      position:fixed; inset:0; z-index:9999;
      background:var(--bg);
      display:flex; flex-direction:column; align-items:center; justify-content:center;
      padding:var(--space-5) var(--space-4) calc(var(--space-5) + env(safe-area-inset-bottom, 0px));
      padding-top:calc(var(--space-5) + env(safe-area-inset-top, 0px));
      animation:pin-fade .25s var(--ease-out, ease-out) both;
    }
    @keyframes pin-fade { from { opacity:0; } to { opacity:1; } }

    .pin-close {
      position:absolute; top:calc(env(safe-area-inset-top, 0px) + var(--space-3)); right:var(--space-4);
      width:40px; height:40px; border-radius:50%;
      border:0.5px solid var(--hairline); background:var(--surface); color:var(--text);
      display:flex; align-items:center; justify-content:center; cursor:pointer;
      transition:background .15s ease, transform .12s ease;
    }
    .pin-close:active { transform:scale(0.94); background:var(--bg); }

    .pin-card {
      width:100%; max-width:340px;
      margin-inline:auto;
      display:flex; flex-direction:column; align-items:center;
      text-align:center;
    }
    @keyframes pin-shake {
      0%, 100% { transform:translateX(0); }
      20% { transform:translateX(-8px); }
      40% { transform:translateX(8px); }
      60% { transform:translateX(-5px); }
      80% { transform:translateX(5px); }
    }
    .pin-card--shake { animation:pin-shake .42s cubic-bezier(.36,.07,.19,.97) both; }

    /* Hero icon: soft accent badge, modest 48px square. margin-inline:auto
       belt-and-braces in case the parent ever loses its flex alignment. */
    .pin-icon {
      width:48px; height:48px; border-radius:14px;
      background:var(--accent-soft); color:var(--accent);
      display:flex; align-items:center; justify-content:center;
      margin:0 auto var(--space-4);
    }
    .pin-icon svg { display:block; }

    .pin-title {
      font-size:22px; font-weight:600; line-height:1.3; margin:0;
      letter-spacing:-0.01em; text-align:center;
    }
    .pin-msg {
      min-height:20px; margin:6px 0 var(--space-5);
      font-size:13px; color:var(--text-muted); line-height:1.5; text-align:center;
      transition:color .15s ease;
    }
    .pin-msg--error { color:var(--danger); font-weight:500; }

    /* Dots: hairline ring → filled accent. Subtle scale-up on fill. */
    .dots {
      display:flex; gap:18px; justify-content:center;
      margin-bottom:var(--space-6);
    }
    .dot {
      width:12px; height:12px; border-radius:50%;
      border:1px solid color-mix(in srgb, var(--text-muted) 50%, transparent);
      background:transparent;
      transition:background .18s ease, border-color .18s ease, transform .18s var(--ease-spring, cubic-bezier(.34,1.56,.64,1));
    }
    .dot--filled {
      background:var(--accent); border-color:var(--accent);
      transform:scale(1.15);
    }

    /* Keypad: 3x4 grid, refined hairline keys (no heavy shadows per CLAUDE.md) */
    .keypad {
      display:grid; grid-template-columns:repeat(3, 1fr);
      gap:14px; width:100%; max-width:300px;
    }
    .key {
      aspect-ratio:1; border-radius:50%;
      border:0.5px solid var(--hairline);
      background:var(--surface); color:var(--text);
      font-size:26px; font-weight:500; font-family:var(--font-app);
      cursor:pointer;
      display:flex; align-items:center; justify-content:center;
      transition:background .15s ease, transform .1s ease, border-color .15s ease;
      -webkit-tap-highlight-color:transparent;
    }
    .key:active {
      background:var(--accent-soft); border-color:transparent;
      color:var(--accent); transform:scale(0.93);
    }
    .key--blank { visibility:hidden; border:none; background:transparent; cursor:default; }
    .key--ghost {
      background:transparent; border-color:transparent;
      color:var(--text-muted);
    }
    .key--ghost:active { color:var(--danger); background:transparent; transform:scale(0.88); }

    /* Compact on shorter viewports (Telegram Mini App can be ~600px) */
    @media (max-height: 680px) {
      .pin-icon { width:42px; height:42px; margin-bottom:var(--space-3); }
      .pin-title { font-size:20px; }
      .pin-msg { margin-bottom:var(--space-4); }
      .dots { margin-bottom:var(--space-4); gap:16px; }
      .keypad { gap:10px; max-width:280px; }
      .key { font-size:23px; }
    }
  `]
})
export class PinLockComponent {
  private prefs = inject(PrefsService);
  private tg = inject(TelegramService);

  /** 'unlock' verifies the stored PIN; 'set' captures a new one (enter + confirm). */
  @Input() mode: 'unlock' | 'set' = 'unlock';
  /** Emitted in 'set' mode once a new PIN is captured and saved. */
  @Output() done = new EventEmitter<void>();
  /** Emitted in 'set' mode when the user closes without setting a PIN. */
  @Output() cancel = new EventEmitter<void>();

  protected digits = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];
  protected entered = signal<string>('');
  protected error = signal<string>('');
  protected shaking = signal(false);
  /** In 'set' mode: the first entry, awaiting a matching confirmation. */
  private firstPin = signal<string | null>(null);

  protected title = computed(() => {
    if (this.mode === 'unlock') return 'បញ្ចូល PIN';
    return this.firstPin() === null ? 'កំណត់ PIN ថ្មី' : 'បញ្ជាក់ PIN ម្ដងទៀត';
  });
  protected hint = computed(() => {
    if (this.mode === 'set' && this.firstPin() === null) return 'បញ្ចូលលេខ ៤ខ្ទង់';
    if (this.mode === 'unlock') return 'ការពារទិន្នន័យហិរញ្ញវត្ថុរបស់អ្នក';
    return '';
  });

  async press(n: string): Promise<void> {
    if (this.entered().length >= 4) return;
    this.error.set('');
    this.tg.haptic();
    this.entered.update(v => v + n);
    if (this.entered().length < 4) return;

    const pin = this.entered();
    // Small delay so the user sees the 4th dot fill before we act.
    setTimeout(() => {
      if (this.mode === 'unlock') {
        this.prefs.unlock(pin).then(ok => {
          if (!ok) this.failWithShake('PIN មិនត្រឹមត្រូវ');
        });
      } else if (this.firstPin() === null) {
        this.firstPin.set(pin);
        this.entered.set('');
      } else if (this.firstPin() === pin) {
        this.prefs.setPin(pin).then(() => this.done.emit());
      } else {
        this.failWithShake('PIN មិនត្រូវគ្នា សូមព្យាយាមម្ដងទៀត');
        this.firstPin.set(null);
      }
    }, 160);
  }

  backspace(): void {
    if (this.entered().length === 0) return;
    this.error.set('');
    this.tg.haptic();
    this.entered.update(v => v.slice(0, -1));
  }

  /** Wrong-PIN feedback: shake the card, clear entry, surface the message. */
  private failWithShake(msg: string): void {
    this.error.set(msg);
    this.entered.set('');
    this.shaking.set(true);
    setTimeout(() => this.shaking.set(false), 450);
  }
}
