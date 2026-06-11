import { Component, OnInit, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { AuthService, apiErrorMessage } from '../../core/services/auth.service';

@Component({
  selector: 'app-login',
  imports: [RouterLink],
  template: `
    <div class="flex min-h-screen items-center justify-center bg-gray-50 px-4">
      <div class="fade-up w-full max-w-sm">
        <a routerLink="/dashboard" class="mb-6 flex items-center justify-center gap-2">
          <i class="ti ti-wallet text-3xl text-primary" aria-hidden="true"></i>
          <span class="text-xl font-semibold">លុយខ្ញុំ</span>
        </a>

        <div class="rounded-2xl border border-gray-100 bg-white p-6">
          <div class="grid grid-cols-2 gap-2 rounded-xl bg-gray-50 p-1">
            <button
              type="button"
              (click)="mode.set('login')"
              class="press rounded-lg py-2 text-sm font-medium"
              [class.bg-white]="mode() === 'login'"
              [class.text-primary]="mode() === 'login'"
              [class.text-gray-500]="mode() !== 'login'"
            >
              ចូលគណនី
            </button>
            <button
              type="button"
              (click)="mode.set('register')"
              class="press rounded-lg py-2 text-sm font-medium"
              [class.bg-white]="mode() === 'register'"
              [class.text-primary]="mode() === 'register'"
              [class.text-gray-500]="mode() !== 'register'"
            >
              បង្កើតគណនី
            </button>
          </div>

          <form class="mt-5 flex flex-col gap-4" (submit)="submit($event)">
            @if (mode() === 'register') {
              <div>
                <label for="name" class="text-sm text-gray-500">ឈ្មោះ</label>
                <input
                  id="name"
                  type="text"
                  autocomplete="name"
                  [value]="name()"
                  (input)="name.set($any($event.target).value)"
                  class="mt-1.5 h-12 w-full rounded-xl border border-gray-200 px-3 outline-none focus:border-primary focus:ring-2 focus:ring-primary/20"
                />
              </div>
            }
            <div>
              <label for="email" class="text-sm text-gray-500">អ៊ីមែល</label>
              <input
                id="email"
                type="email"
                autocomplete="email"
                [value]="email()"
                (input)="email.set($any($event.target).value)"
                class="mt-1.5 h-12 w-full rounded-xl border border-gray-200 px-3 outline-none focus:border-primary focus:ring-2 focus:ring-primary/20"
              />
            </div>
            <div>
              <label for="password" class="text-sm text-gray-500">ពាក្យសម្ងាត់</label>
              <input
                id="password"
                type="password"
                autocomplete="current-password"
                [value]="password()"
                (input)="password.set($any($event.target).value)"
                class="mt-1.5 h-12 w-full rounded-xl border border-gray-200 px-3 outline-none focus:border-primary focus:ring-2 focus:ring-primary/20"
              />
              @if (mode() === 'register') {
                <p class="mt-1 text-xs text-gray-400">យ៉ាងតិច 6 តួអក្សរ</p>
              }
            </div>

            @if (error()) {
              <p class="rounded-xl bg-red-50 px-3 py-2 text-sm text-expense">{{ error() }}</p>
            }

            <button
              type="submit"
              [disabled]="busy()"
              class="press w-full rounded-xl bg-primary py-3 font-medium text-white disabled:bg-gray-200 disabled:text-gray-400"
            >
              @if (busy()) {
                កំពុងដំណើរការ…
              } @else {
                {{ mode() === 'login' ? 'ចូលគណនី' : 'បង្កើតគណនី' }}
              }
            </button>
          </form>

          @if (googleClientId() || telegramBot()) {
            <div class="my-5 flex items-center gap-3">
              <span class="h-px flex-1 bg-gray-200"></span>
              <span class="text-xs text-gray-400">ឬបន្តជាមួយ</span>
              <span class="h-px flex-1 bg-gray-200"></span>
            </div>
            <div class="flex flex-col items-center gap-3">
              @if (googleClientId()) {
                <div id="google-btn"></div>
              }
              @if (telegramBot()) {
                <div id="telegram-btn"></div>
              }
            </div>
          }
        </div>

        <p class="mt-4 text-center text-xs text-gray-400">
          ត្រូវការគណនីសម្រាប់មុខងារបំណុល និងការធ្វើសមកាលកម្ម
        </p>
      </div>
    </div>
  `,
})
export class Login implements OnInit {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);

  readonly mode = signal<'login' | 'register'>('login');
  readonly name = signal('');
  readonly email = signal('');
  readonly password = signal('');
  readonly error = signal<string | null>(null);
  readonly busy = signal(false);
  readonly googleClientId = signal<string | null>(null);
  readonly telegramBot = signal<string | null>(null);

  async ngOnInit(): Promise<void> {
    try {
      const config = await this.auth.fetchConfig();
      this.googleClientId.set(config.googleClientId);
      this.telegramBot.set(config.telegramBotUsername);
      // Wait one macrotask so the @if containers exist before mounting widgets.
      setTimeout(() => {
        if (config.googleClientId) this.initGoogle(config.googleClientId);
        if (config.telegramBotUsername) this.initTelegram(config.telegramBotUsername);
      });
    } catch {
      // API down → email/password form still works for error display.
    }
  }

  async submit(event: Event): Promise<void> {
    event.preventDefault();
    await this.finishLogin(async () => {
      if (this.mode() === 'login') {
        await this.auth.login(this.email().trim(), this.password());
      } else {
        await this.auth.register(this.name().trim(), this.email().trim(), this.password());
      }
    });
  }

  private async finishLogin(fn: () => Promise<void>): Promise<void> {
    this.error.set(null);
    this.busy.set(true);
    try {
      await fn();
      const returnUrl = this.route.snapshot.queryParamMap.get('returnUrl') ?? '/debts';
      await this.router.navigateByUrl(returnUrl);
    } catch (err) {
      this.error.set(apiErrorMessage(err));
    } finally {
      this.busy.set(false);
    }
  }

  private initGoogle(clientId: string): void {
    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.onload = () => {
      const google = (window as unknown as { google?: any }).google;
      if (!google) return;
      google.accounts.id.initialize({
        client_id: clientId,
        callback: (resp: { credential: string }) =>
          void this.finishLogin(() => this.auth.loginWithGoogle(resp.credential)),
      });
      google.accounts.id.renderButton(document.getElementById('google-btn'), {
        theme: 'outline',
        size: 'large',
        width: 300,
        text: 'continue_with',
      });
    };
    document.head.appendChild(script);
  }

  private initTelegram(botUsername: string): void {
    (window as unknown as { onTelegramAuth?: (user: Record<string, unknown>) => void }).onTelegramAuth =
      (user) => void this.finishLogin(() => this.auth.loginWithTelegram(user));
    const script = document.createElement('script');
    script.src = 'https://telegram.org/js/telegram-widget.js?22';
    script.async = true;
    script.setAttribute('data-telegram-login', botUsername);
    script.setAttribute('data-size', 'large');
    script.setAttribute('data-onauth', 'onTelegramAuth(user)');
    script.setAttribute('data-request-access', 'write');
    document.getElementById('telegram-btn')?.appendChild(script);
  }
}
