import { Component } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';

interface NavItem {
  path: string;
  icon: string;
  label: string;
  labelShort: string;
}

@Component({
  selector: 'app-main-layout',
  imports: [RouterOutlet, RouterLink, RouterLinkActive],
  template: `
    <div class="min-h-screen">
      <aside
        class="fixed inset-y-0 left-0 z-30 hidden w-60 flex-col gap-1 border-r border-gray-200 bg-white px-3 py-6 lg:flex"
      >
        <a routerLink="/dashboard" class="mb-6 flex items-center gap-2 px-3">
          <i class="ti ti-wallet text-2xl text-primary" aria-hidden="true"></i>
          <span class="text-lg font-semibold">លុយខ្ញុំ</span>
        </a>
        @for (item of nav; track item.path) {
          <a
            [routerLink]="item.path"
            routerLinkActive="bg-primary-soft! text-primary!"
            class="press flex items-center gap-3 rounded-xl px-3 py-2.5 text-[15px] text-gray-500 hover:bg-gray-50"
          >
            <i class="ti ti-{{ item.icon }} text-xl" aria-hidden="true"></i>
            {{ item.label }}
          </a>
        }
        <a
          routerLink="/add"
          class="press mt-4 flex items-center justify-center gap-2 rounded-xl bg-primary px-3 py-2.5 text-white"
        >
          <i class="ti ti-plus text-lg" aria-hidden="true"></i>
          បន្ថែមប្រតិបត្តិការ
        </a>
      </aside>

      <main class="pb-28 lg:pb-10 lg:pl-60">
        <div class="mx-auto w-full max-w-4xl px-4 pt-6">
          <router-outlet />
        </div>
      </main>

      <nav
        class="fixed inset-x-0 bottom-0 z-30 border-t border-gray-200 bg-white lg:hidden"
        aria-label="ម៉ឺនុយរុករក"
      >
        <div class="grid h-16 grid-cols-5 items-center">
          @for (item of nav.slice(0, 2); track item.path) {
            <a
              [routerLink]="item.path"
              routerLinkActive="text-primary!"
              class="flex flex-col items-center gap-0.5 text-gray-400"
            >
              <i class="ti ti-{{ item.icon }} text-[22px]" aria-hidden="true"></i>
              <span class="text-[10px] leading-tight">{{ item.labelShort }}</span>
            </a>
          }
          <div class="flex justify-center">
            <a
              routerLink="/add"
              aria-label="បន្ថែមប្រតិបត្តិការ"
              class="press -mt-7 flex h-14 w-14 items-center justify-center rounded-full bg-primary text-white shadow-lg shadow-primary/30"
            >
              <i class="ti ti-plus text-2xl" aria-hidden="true"></i>
            </a>
          </div>
          @for (item of nav.slice(2); track item.path) {
            <a
              [routerLink]="item.path"
              routerLinkActive="text-primary!"
              class="flex flex-col items-center gap-0.5 text-gray-400"
            >
              <i class="ti ti-{{ item.icon }} text-[22px]" aria-hidden="true"></i>
              <span class="text-[10px] leading-tight">{{ item.labelShort }}</span>
            </a>
          }
        </div>
      </nav>
    </div>
  `,
})
export class MainLayout {
  readonly nav: NavItem[] = [
    { path: '/dashboard', icon: 'home', label: 'ផ្ទាំងគ្រប់គ្រង', labelShort: 'ផ្ទះ' },
    { path: '/transactions', icon: 'list', label: 'ប្រតិបត្តិការ', labelShort: 'បញ្ជី' },
    { path: '/debts', icon: 'users', label: 'បំណុល', labelShort: 'បំណុល' },
    { path: '/settings', icon: 'settings', label: 'ការកំណត់', labelShort: 'កំណត់' },
  ];
}
