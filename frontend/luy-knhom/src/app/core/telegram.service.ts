import { Injectable } from '@angular/core';

/** Minimal typings for the Telegram WebApp object we use. */
interface TelegramWebApp {
  initData: string;
  initDataUnsafe?: { user?: { id: number; first_name?: string }; start_param?: string };
  colorScheme?: 'light' | 'dark';
  themeParams?: Record<string, string>;
  viewportHeight?: number;
  viewportStableHeight?: number;
  // Bot API 8.0 safe areas. Device notch insets + the area Telegram's own UI
  // (header) covers inside the webview. Often the ONLY reliable insets on mobile —
  // CSS env(safe-area-inset-*) frequently reports 0 inside the Telegram webview.
  safeAreaInset?: { top: number; right: number; bottom: number; left: number };
  contentSafeAreaInset?: { top: number; right: number; bottom: number; left: number };
  ready(): void;
  expand(): void;
  onEvent?(event: string, cb: () => void): void;
  setHeaderColor?(color: string): void;
  setBackgroundColor?(color: string): void;
  disableVerticalSwipes?(): void;
  openTelegramLink?(url: string): void;
  shareMessage?(msgId: string, cb?: (ok: boolean) => void): void;
  showConfirm?(message: string, cb: (confirmed: boolean) => void): void;
  showAlert?(message: string, cb?: () => void): void;
  HapticFeedback?: { impactOccurred(style: string): void };
}

declare global {
  interface Window {
    Telegram?: { WebApp?: TelegramWebApp };
  }
}

@Injectable({ providedIn: 'root' })
export class TelegramService {
  private wa = window.Telegram?.WebApp;

  /** True when running inside the Telegram Mini App container. */
  get isTelegram(): boolean {
    return !!this.wa && !!this.wa.initData;
  }

  get initData(): string {
    return this.wa?.initData ?? '';
  }

  get startParam(): string {
    return this.wa?.initDataUnsafe?.start_param ?? '';
  }

  get isDark(): boolean {
    return this.wa?.colorScheme === 'dark';
  }

  /** Call once on app startup: signal ready, expand to full height. */
  init(): void {
    if (!this.wa) return;
    try {
      this.wa.ready();
      this.wa.expand();
      // Stop an accidental swipe-down from minimising/closing the Mini App while
      // the user is scrolling a list (Bot API 7.7+; no-op on older clients).
      this.wa.disableVerticalSwipes?.();
      // The app is a fixed light-neutral (Apple-clean) theme regardless of the
      // user's Telegram light/dark setting, so pin the Telegram header/background
      // to our screen surface (#F2F2F7) — no dark seam for dark-theme users.
      this.wa.setHeaderColor?.('#F2F2F7');
      this.wa.setBackgroundColor?.('#F2F2F7');
      // Webview-safe height: never trust 100vh inside the Telegram container.
      // Drive --app-height from viewportStableHeight and keep it in sync.
      this.syncViewportHeight();
      this.wa.onEvent?.('viewportChanged', () => this.syncViewportHeight());
      // Safe areas: feed Telegram's insets into CSS vars so headers clear the
      // Telegram bar / notch and the tab bar clears the home indicator. These
      // change on rotate / fullscreen toggles, so keep them in sync.
      this.applySafeAreas();
      this.wa.onEvent?.('safeAreaChanged', () => this.applySafeAreas());
      this.wa.onEvent?.('contentSafeAreaChanged', () => this.applySafeAreas());
    } catch {
      /* ignore — not in Telegram */
    }
  }

  /** Total top/bottom inset = device notch + Telegram's own UI overlap. */
  private applySafeAreas(): void {
    const sa = this.wa?.safeAreaInset;
    const ca = this.wa?.contentSafeAreaInset;
    const top = (sa?.top ?? 0) + (ca?.top ?? 0);
    const bottom = (sa?.bottom ?? 0) + (ca?.bottom ?? 0);
    const root = document.documentElement.style;
    root.setProperty('--tg-safe-top', `${top}px`);
    root.setProperty('--tg-safe-bottom', `${bottom}px`);
  }

  /**
   * Native confirm dialog. Inside Telegram uses WebApp.showConfirm (the browser
   * `confirm()` is unreliable / blocked in some Telegram webviews); falls back to
   * the browser dialog elsewhere. Returns a Promise<boolean> either way.
   */
  confirm(message: string): Promise<boolean> {
    if (this.wa?.showConfirm) {
      return new Promise<boolean>((resolve) => {
        try {
          this.wa!.showConfirm!(message, (ok) => resolve(!!ok));
        } catch {
          resolve(window.confirm(message));
        }
      });
    }
    return Promise.resolve(window.confirm(message));
  }

  /**
   * Native alert dialog. Inside Telegram uses WebApp.showAlert (the browser
   * `alert()` is unreliable / blocked in some Telegram webviews); falls back to
   * the browser dialog elsewhere. Returns a Promise that resolves when dismissed.
   */
  alert(message: string): Promise<void> {
    if (this.wa?.showAlert) {
      return new Promise<void>((resolve) => {
        try {
          this.wa!.showAlert!(message, () => resolve());
        } catch {
          window.alert(message);
          resolve();
        }
      });
    }
    window.alert(message);
    return Promise.resolve();
  }

  /**
   * Mirror Telegram's viewport heights into CSS vars.
   * --app-height  → the STABLE height (used for page layout; avoids jitter).
   * --tg-viewport → the LIVE current height. Inside Telegram the mini app can be
   *   only partially expanded, so the visible area is SMALLER than the stable
   *   height. Bottom-anchored overlays (modals/sheets) must use the live value,
   *   otherwise they extend below the visible fold and hide their buttons.
   *   CSS dvh/svh can't see this Telegram-collapsed state — only the API can.
   */
  private syncViewportHeight(): void {
    const root = document.documentElement.style;
    const stable = this.wa?.viewportStableHeight ?? this.wa?.viewportHeight;
    if (stable && stable > 0) {
      root.setProperty('--app-height', `${stable}px`);
    }
    const live = this.wa?.viewportHeight ?? this.wa?.viewportStableHeight;
    if (live && live > 0) {
      root.setProperty('--tg-viewport', `${live}px`);
    }
  }

  haptic(): void {
    try {
      this.wa?.HapticFeedback?.impactOccurred('light');
    } catch {
      /* noop */
    }
  }

  openLink(url: string): void {
    if (this.wa?.openTelegramLink) this.wa.openTelegramLink(url);
    else window.open(url, '_blank');
  }
}
