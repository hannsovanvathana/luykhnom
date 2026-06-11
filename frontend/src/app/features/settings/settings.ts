import { Component, inject } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { AuthService } from '../../core/services/auth.service';

@Component({
  selector: 'app-settings',
  imports: [RouterLink],
  template: `
    <header class="fade-up">
      <h1 class="text-xl font-semibold">ការកំណត់</h1>
    </header>

    <div class="fade-up mx-auto mt-5 max-w-md" style="animation-delay: 60ms">
      @if (auth.isLoggedIn()) {
        <div class="rounded-2xl border border-gray-100 bg-white p-5">
          <div class="flex items-center gap-3">
            <div
              class="flex h-12 w-12 items-center justify-center rounded-full bg-primary-soft text-base font-medium text-primary"
            >
              {{ initials() }}
            </div>
            <div class="min-w-0">
              <p class="truncate font-medium">{{ auth.user()?.name }}</p>
              <p class="truncate text-sm text-gray-500">{{ auth.user()?.email }}</p>
            </div>
          </div>
          <button
            type="button"
            (click)="logout()"
            class="press mt-5 inline-flex w-full items-center justify-center gap-2 rounded-xl border border-gray-200 py-2.5 text-sm text-expense"
          >
            <i class="ti ti-logout" aria-hidden="true"></i>
            ចាកចេញ
          </button>
        </div>
      } @else {
        <div class="rounded-2xl border border-gray-100 bg-white p-5 text-center">
          <i class="ti ti-user-circle text-4xl text-gray-300" aria-hidden="true"></i>
          <p class="mt-2 text-sm text-gray-500">
            ចូលគណនីដើម្បីប្រើមុខងារបំណុល និងការធ្វើសមកាលកម្ម
          </p>
          <a
            routerLink="/login"
            class="press mt-4 inline-flex items-center gap-2 rounded-xl bg-primary px-5 py-2.5 text-sm text-white"
          >
            <i class="ti ti-login" aria-hidden="true"></i>
            ចូលគណនី
          </a>
        </div>
      }

      <div class="mt-4 rounded-2xl border border-gray-100 bg-white p-5">
        <p class="text-sm font-medium">នឹងមកដល់ឆាប់ៗនេះ</p>
        <ul class="mt-2 flex flex-col gap-2 text-sm text-gray-500">
          <li class="flex items-center gap-2">
            <i class="ti ti-language" aria-hidden="true"></i>
            ភាសា ខ្មែរ / English
          </li>
          <li class="flex items-center gap-2">
            <i class="ti ti-moon" aria-hidden="true"></i>
            របៀបងងឹត
          </li>
          <li class="flex items-center gap-2">
            <i class="ti ti-qrcode" aria-hidden="true"></i>
            គណនី Bakong សម្រាប់ KHQR
          </li>
        </ul>
      </div>
    </div>
  `,
})
export class Settings {
  readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  initials(): string {
    return (this.auth.user()?.name ?? '?')
      .split(/\s+/)
      .slice(0, 2)
      .map((p) => p.charAt(0).toUpperCase())
      .join('');
  }

  logout(): void {
    this.auth.logout();
    void this.router.navigateByUrl('/dashboard');
  }
}
