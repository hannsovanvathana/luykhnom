import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { API_BASE, TOKEN_KEY, USER_KEY } from '../api';

export interface AuthUser {
  id: string;
  email: string | null;
  name: string;
  photoUrl?: string | null;
}

interface AuthResponse {
  token: string;
  user: AuthUser;
}

export interface AuthConfig {
  googleClientId: string | null;
  telegramBotUsername: string | null;
}

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly http = inject(HttpClient);

  readonly token = signal<string | null>(localStorage.getItem(TOKEN_KEY));
  readonly user = signal<AuthUser | null>(loadUser());
  readonly isLoggedIn = computed(() => this.token() !== null);

  async login(email: string, password: string): Promise<void> {
    const res = await firstValueFrom(
      this.http.post<AuthResponse>(`${API_BASE}/auth/login`, { email, password }),
    );
    this.store(res);
  }

  async register(name: string, email: string, password: string): Promise<void> {
    const res = await firstValueFrom(
      this.http.post<AuthResponse>(`${API_BASE}/auth/register`, { name, email, password }),
    );
    this.store(res);
  }

  async loginWithGoogle(credential: string): Promise<void> {
    const res = await firstValueFrom(
      this.http.post<AuthResponse>(`${API_BASE}/auth/google`, { credential }),
    );
    this.store(res);
  }

  async loginWithTelegram(data: Record<string, unknown>): Promise<void> {
    const res = await firstValueFrom(
      this.http.post<AuthResponse>(`${API_BASE}/auth/telegram`, data),
    );
    this.store(res);
  }

  fetchConfig(): Promise<AuthConfig> {
    return firstValueFrom(this.http.get<AuthConfig>(`${API_BASE}/auth/config`));
  }

  logout(): void {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
    this.token.set(null);
    this.user.set(null);
  }

  private store(res: AuthResponse): void {
    localStorage.setItem(TOKEN_KEY, res.token);
    localStorage.setItem(USER_KEY, JSON.stringify(res.user));
    this.token.set(res.token);
    this.user.set(res.user);
  }
}

export function apiErrorMessage(err: unknown): string {
  if (err instanceof HttpErrorResponse) {
    if (err.status === 0) {
      return 'មិនអាចភ្ជាប់ទៅ API បានទេ — តើ backend កំពុងដំណើរការទេ?';
    }
    const message = (err.error as { message?: string | string[] } | null)?.message;
    if (Array.isArray(message)) return message.join(', ');
    if (typeof message === 'string') return message;
  }
  return 'មានបញ្ហាមិនរំពឹងទុក សូមព្យាយាមម្ដងទៀត';
}

function loadUser(): AuthUser | null {
  try {
    const raw = localStorage.getItem(USER_KEY);
    return raw ? (JSON.parse(raw) as AuthUser) : null;
  } catch {
    return null;
  }
}
