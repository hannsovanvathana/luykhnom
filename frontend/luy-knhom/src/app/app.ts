import { Component, OnInit, inject, signal } from '@angular/core';
import { RouterOutlet, Router } from '@angular/router';
import { TelegramService } from './core/telegram.service';
import { AuthService } from './core/auth.service';
import { SwUpdate } from '@angular/service-worker';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet],
  templateUrl: './app.html',
  styleUrl: './app.scss',
})
export class App implements OnInit {
  private tg = inject(TelegramService);
  private auth = inject(AuthService);
  private router = inject(Router);
  private swUpdate = inject(SwUpdate);

  protected readonly ready = signal(false);
  protected readonly error = signal<string | null>(null);

  async ngOnInit(): Promise<void> {
    if (this.swUpdate.isEnabled) {
      this.swUpdate.versionUpdates.subscribe((evt) => {
        if (evt.type === 'VERSION_READY') {
          window.location.reload();
        }
      });
      this.swUpdate.checkForUpdate().catch(() => {});
    }

    this.tg.init();

    if (!this.tg.isTelegram && !this.auth.isAuthenticated()) {
      // Browser/PWA without a session — show the login screen.
      this.error.set('telegram-only');
      this.ready.set(true);
      this.router.navigateByUrl('/login');
      return;
    }

    const ok = await this.auth.login();
    this.ready.set(true);
    if (ok || this.auth.isAuthenticated()) {
      const startParam = this.tg.startParam;
      if (startParam) {
        if (startParam.startsWith('edit')) {
          const id = startParam.substring(4);
          this.router.navigate(['/edit', id]);
          return;
        }
        if (startParam.startsWith('debt')) {
          const id = startParam.substring(4);
          this.router.navigate(['/debts', id]);
          return;
        }
      }
    } else {
      this.router.navigateByUrl('/login');
    }
  }
}
