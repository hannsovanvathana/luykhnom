import { Injectable } from '@angular/core';

/** Minimal typings for the Telegram WebApp object we use. */
interface TelegramWebApp {
  initData: string;
  initDataUnsafe?: { user?: { id: number; first_name?: string } };
  colorScheme?: 'light' | 'dark';
  themeParams?: Record<string, string>;
  viewportHeight?: number;
  viewportStableHeight?: number;
  ready(): void;
  expand(): void;
  onEvent?(event: string, cb: () => void): void;
  setHeaderColor?(color: string): void;
  openTelegramLink?(url: string): void;
  shareMessage?(msgId: string, cb?: (ok: boolean) => void): void;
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

  get isDark(): boolean {
    return this.wa?.colorScheme === 'dark';
  }

  /** Call once on app startup: signal ready, expand to full height. */
  init(): void {
    if (!this.wa) return;
    try {
      this.wa.ready();
      this.wa.expand();
      // Webview-safe height: never trust 100vh inside the Telegram container.
      // Drive --app-height from viewportStableHeight and keep it in sync.
      this.syncViewportHeight();
      this.wa.onEvent?.('viewportChanged', () => this.syncViewportHeight());
    } catch {
      /* ignore — not in Telegram */
    }
  }

  /** Mirror Telegram's stable viewport height into the --app-height CSS var. */
  private syncViewportHeight(): void {
    const h = this.wa?.viewportStableHeight ?? this.wa?.viewportHeight;
    if (h && h > 0) {
      document.documentElement.style.setProperty('--app-height', `${h}px`);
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
