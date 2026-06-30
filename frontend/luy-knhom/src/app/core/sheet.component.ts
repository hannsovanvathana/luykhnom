import { Component, EventEmitter, Input, OnDestroy, Output } from '@angular/core';

/**
 * Reusable bottom-sheet modal — Telegram Mini App safe.
 *
 * Why this exists: the previous per-screen `.modal { position:fixed; bottom:0 }`
 * pattern put the primary action button at the BOTTOM of the sheet. Inside the
 * Telegram webview the mini app can be only partially expanded, so the bottom of
 * the sheet falls below the visible fold (or behind the floating tab bar) and the
 * Save button becomes unreachable.
 *
 * This component fixes that for good:
 *  - The overlay is bound to Telegram's LIVE viewport height (--tg-viewport), not
 *    the full layout viewport, so the sheet always lands inside the visible area.
 *  - The Cancel / Save actions live in a HEADER at the TOP of the sheet (iOS form
 *    sheet pattern) — always visible regardless of how the bottom is clipped.
 *  - Body scroll is locked while open so a scrolled <body> can't offset the
 *    fixed overlay on iOS.
 *
 * Form markup is projected via <ng-content>, so each screen keeps its own fields
 * and field styles; only the chrome (backdrop, header, scroll) is shared.
 */
@Component({
  selector: 'app-sheet',
  standalone: true,
  template: `
    <div class="sheet-backdrop" (click)="onClose()">
      <div class="sheet" (click)="$event.stopPropagation()">
        <div class="sheet__handle"></div>
        <div class="sheet__head">
          <button class="sheet__btn" type="button" (click)="onClose()">{{ cancelLabel }}</button>
          <h3 class="sheet__title">{{ title }}</h3>
          @if (saveLabel) {
            <button class="sheet__btn sheet__btn--save" type="button" (click)="save.emit()" [disabled]="busy">
              {{ busy ? '…' : saveLabel }}
            </button>
          } @else {
            <span class="sheet__btn sheet__btn--spacer"></span>
          }
        </div>
        <div class="sheet__body">
          <ng-content></ng-content>
        </div>
      </div>
    </div>
  `,
  styles: [`
    .sheet-backdrop {
      position:fixed; top:0; left:0; right:0;
      height:var(--tg-viewport, var(--app-height, 100dvh)); z-index:1000;
      background:rgba(0,0,0,0.5);
      display:flex; align-items:flex-end; justify-content:center;
      animation:sheet-fade .2s ease-out both;
    }
    .sheet {
      position:relative; width:100%; max-width:500px;
      max-height:100%; display:flex; flex-direction:column; min-height:0;
      background:var(--surface); border-radius:var(--radius-xl) var(--radius-xl) 0 0;
      padding:var(--space-5); padding-bottom:calc(var(--space-5) + var(--safe-bottom));
      box-shadow:0 -4px 20px rgba(0,0,0,0.12);
      animation:sheet-up .26s ease-out both;
    }
    @keyframes sheet-fade { from { opacity:0; } to { opacity:1; } }
    @keyframes sheet-up { from { transform:translateY(8%); opacity:.6; } to { transform:none; opacity:1; } }

    .sheet__handle { width:36px; height:4px; border-radius:99px; background:var(--hairline); margin:-6px auto var(--space-3); flex-shrink:0; }
    .sheet__head { display:flex; align-items:center; gap:var(--space-2); margin-bottom:var(--space-3); flex-shrink:0; }
    .sheet__title { flex:1; min-width:0; text-align:center; font-size:17px; font-weight:600; margin:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
    .sheet__btn { flex-shrink:0; min-width:64px; background:none; border:none; font-family:var(--font-app); font-size:15px; color:var(--text-muted); cursor:pointer; padding:6px 2px; text-align:left; }
    .sheet__btn--save { color:var(--accent); font-weight:700; text-align:right; }
    .sheet__btn--spacer { visibility:hidden; }
    .sheet__btn:disabled { opacity:.45; }

    .sheet__body { flex:1 1 auto; overflow-y:auto; min-height:0; -webkit-overflow-scrolling:touch; }
  `],
})
export class SheetComponent implements OnDestroy {
  @Input() title = '';
  @Input() cancelLabel = 'បិទ';
  /** Primary action label. Omit to render a view-only sheet (no save button). */
  @Input() saveLabel?: string;
  @Input() busy = false;

  @Output() close = new EventEmitter<void>();
  @Output() save = new EventEmitter<void>();

  constructor() {
    // Lock background scroll while the sheet is mounted.
    document.body.style.overflow = 'hidden';
  }

  ngOnDestroy(): void {
    document.body.style.overflow = '';
  }

  onClose(): void { this.close.emit(); }
}
