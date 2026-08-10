import { Injectable, computed, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../environments/environment';
import { AuthResponse, UserDto } from './models';
import { TelegramService } from './telegram.service';
import { safeStorage } from './safe-storage';
import { clearTransactionDraft } from './transaction-draft';

const TOKEN_KEY = 'luy_knhom_token';

@Injectable({ providedIn: 'root' })
export class AuthService {
  private http = inject(HttpClient);
  private tg = inject(TelegramService);

  private readonly _token = signal<string | null>(safeStorage.getItem(TOKEN_KEY));
  private readonly _user = signal<UserDto | null>(null);

  readonly user = this._user.asReadonly();
  readonly isAuthenticated = computed(() => !!this._token());

  /** Last login failure reason (for diagnostics on the login screen). */
  lastError: string | null = null;

  get token(): string | null {
    return this._token();
  }

  /** Validate Telegram initData with the backend and store the JWT. */
  async login(): Promise<boolean> {
    this.lastError = null;
    if (!this.tg.isTelegram) {
      // Outside Telegram (e.g. browser PWA dev) we cannot do initData auth.
      this.lastError = 'Not running inside Telegram (no initData).';
      return this.isAuthenticated();
    }
    try {
      const res = await firstValueFrom(
        this.http.post<AuthResponse>(`${environment.apiBase}/auth/telegram`, {
          initData: this.tg.initData,
        }),
      );
      this.setSession(res.token, res.user);
      return true;
    } catch (e: unknown) {
      // Surface the real reason (HTTP status + server error) for diagnostics.
      const err = e as { status?: number; error?: { error?: string }; message?: string };
      const reason = err?.error?.error ?? err?.message ?? 'unknown';
      this.lastError = `HTTP ${err?.status ?? '?'}: ${reason}`;
      this.logout();
      return false;
    }
  }

  setUser(user: UserDto): void {
    this._user.set(user);
  }

  private setSession(token: string, user: UserDto): void {
    this._token.set(token);
    this._user.set(user);
    safeStorage.setItem(TOKEN_KEY, token);
  }

  logout(): void {
    this._token.set(null);
    this._user.set(null);
    safeStorage.removeItem(TOKEN_KEY);
    clearTransactionDraft();
  }
}
