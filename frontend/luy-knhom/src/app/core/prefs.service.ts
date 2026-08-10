import { Injectable, signal, effect } from '@angular/core';
import { Currency } from './models';
import { safeStorage } from './safe-storage';
import { readableAccentText } from './theme-color';
import {
  OPTIONAL_FEATURE_KEYS,
  type OptionalFeatureKey,
  parseHiddenFeatures,
  serializeHiddenFeatures,
} from './feature-visibility';

@Injectable({
  providedIn: 'root'
})
export class PrefsService {
  private readonly THEME_KEY = 'lk_theme_color';
  private readonly PIN_KEY = 'lk_pin_lock';

  private readonly WALLET_KEY = 'lk_last_wallet';
  private readonly LOCATION_KEY = 'lk_location_enabled';
  private readonly HIDDEN_FEATURES_KEY = 'lk_hidden_features_v1';

  private _currency = signal<Currency>((safeStorage.getItem('prefs_currency') as Currency) || 'KHR');
  public readonly currency = this._currency.asReadonly();

  /** Last wallet used on add — pre-selected next time so balances stay assigned. */
  readonly lastWalletId = signal<number | null>(
    safeStorage.getItem(this.WALLET_KEY) ? Number(safeStorage.getItem(this.WALLET_KEY)) : null);

  /** Whether to capture location on new transactions. Defaults ON (opt-out). */
  readonly locationEnabled = signal<boolean>(safeStorage.getItem(this.LOCATION_KEY) !== '0');

  /** Optional shortcuts hidden on this device. Feature data and routes stay intact. */
  readonly hiddenFeatures = signal<readonly OptionalFeatureKey[]>(
    parseHiddenFeatures(safeStorage.getItem(this.HIDDEN_FEATURES_KEY)),
  );

  // Default accent = the Apple-clean muted green (matches --accent in styles.scss).
  readonly themeColor = signal<string>(safeStorage.getItem(this.THEME_KEY) || '#34C759');
  readonly pin = signal<string | null>(safeStorage.getItem(this.PIN_KEY));
  readonly isLocked = signal<boolean>(!!safeStorage.getItem(this.PIN_KEY));

  constructor() {
    // Migrate the legacy default green to the new Apple-clean accent so existing
    // users pick up the redesign instead of staying on the old #1e9e6a.
    if (safeStorage.getItem(this.THEME_KEY) === '#1e9e6a') {
      this.themeColor.set('#34C759');
    }

    effect(() => {
      const color = this.themeColor();
      document.documentElement.style.setProperty('--accent', color);
      document.documentElement.style.setProperty('--accent-text', readableAccentText(color));
      if (color.startsWith('#') && color.length === 7) {
        const r = parseInt(color.slice(1, 3), 16);
        const g = parseInt(color.slice(3, 5), 16);
        const b = parseInt(color.slice(5, 7), 16);
        document.documentElement.style.setProperty('--accent-soft', `rgba(${r}, ${g}, ${b}, 0.15)`);
      }
      safeStorage.setItem(this.THEME_KEY, color);
    });

    effect(() => {
      const p = this.pin();
      if (p) safeStorage.setItem(this.PIN_KEY, p);
      else safeStorage.removeItem(this.PIN_KEY);
    });
  }

  setCurrency(c: Currency) {
    this._currency.set(c);
    safeStorage.setItem('prefs_currency', c);
  }

  setTheme(colorHex: string): void {
    this.themeColor.set(colorHex);
  }

  setLastWallet(id: number | null): void {
    this.lastWalletId.set(id);
    if (id == null) safeStorage.removeItem(this.WALLET_KEY);
    else safeStorage.setItem(this.WALLET_KEY, String(id));
  }

  setLocationEnabled(on: boolean): void {
    this.locationEnabled.set(on);
    safeStorage.setItem(this.LOCATION_KEY, on ? '1' : '0');
  }

  featureVisible(feature: OptionalFeatureKey): boolean {
    return !this.hiddenFeatures().includes(feature);
  }

  setFeatureVisible(feature: OptionalFeatureKey, visible: boolean): void {
    const hidden = new Set(this.hiddenFeatures());
    if (visible) hidden.delete(feature);
    else hidden.add(feature);

    const next = OPTIONAL_FEATURE_KEYS.filter((key) => hidden.has(key));
    this.hiddenFeatures.set(next);
    safeStorage.setItem(this.HIDDEN_FEATURES_KEY, serializeHiddenFeatures(next));
  }

  /** Hide every optional shortcut while keeping the core money flow unchanged. */
  useSimpleFeatures(): void {
    const hidden = [...OPTIONAL_FEATURE_KEYS];
    this.hiddenFeatures.set(hidden);
    safeStorage.setItem(this.HIDDEN_FEATURES_KEY, serializeHiddenFeatures(hidden));
  }

  showAllFeatures(): void {
    this.hiddenFeatures.set([]);
    safeStorage.removeItem(this.HIDDEN_FEATURES_KEY);
  }

  // NOTE: this is a *soft lock* — a client-side convenience gate to deter casual
  // snooping, NOT real security (the check runs in the browser and can be bypassed by
  // anyone with the device + dev tools). We store a salted SHA-256 of the PIN so the
  // raw 4 digits aren't sitting in localStorage in clear text.
  private static readonly PIN_SALT = 'luyknhom::pin::v1';

  private async hashPin(raw: string): Promise<string> {
    // crypto.subtle only exists in a secure context (https:// or localhost). In an
    // insecure webview it's undefined — fall back to a lightweight non-crypto hash
    // so the soft-lock still functions (it's a convenience gate, not real security).
    const salted = PrefsService.PIN_SALT + raw;
    if (globalThis.crypto?.subtle) {
      try {
        const data = new TextEncoder().encode(salted);
        const buf = await crypto.subtle.digest('SHA-256', data);
        return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('');
      } catch {
        /* fall through to the simple hash */
      }
    }
    // djb2 — deterministic, no crypto dependency. Prefixed so it never collides
    // with a real SHA-256 hex string on the same stored value.
    let h = 5381;
    for (let i = 0; i < salted.length; i++) h = ((h << 5) + h + salted.charCodeAt(i)) | 0;
    return 'djb2:' + (h >>> 0).toString(16);
  }

  /** Pass the raw PIN to set it (stored hashed), or null to disable the lock. */
  async setPin(newPin: string | null): Promise<void> {
    if (!newPin) {
      this.pin.set(null);
      this.isLocked.set(false);
      return;
    }
    this.pin.set(await this.hashPin(newPin));
    // Don't lock the user out of the session they just set it in — the gate engages on
    // the next app launch (isLocked is seeded from stored-PIN presence on load).
    this.isLocked.set(false);
  }

  async unlock(enteredPin: string): Promise<boolean> {
    const stored = this.pin();
    if (!stored) { this.isLocked.set(false); return true; }
    const hash = await this.hashPin(enteredPin);
    // Accept the hash; also accept a legacy clear-text PIN once, then upgrade it.
    if (stored === hash || stored === enteredPin) {
      if (stored === enteredPin) this.pin.set(hash); // migrate old plaintext → hash
      this.isLocked.set(false);
      return true;
    }
    return false;
  }

  lock(): void {
    if (this.pin()) {
      this.isLocked.set(true);
    }
  }
}
