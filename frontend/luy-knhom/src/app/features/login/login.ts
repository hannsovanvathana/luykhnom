import { Component, inject, signal, ChangeDetectionStrategy } from '@angular/core';
import { Router } from '@angular/router';
import { AuthService } from '../../core/auth.service';
import { TelegramService } from '../../core/telegram.service';

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'app-login',
  template: `
    <div class="login">
      <div class="login__brand">លុយខ្ញុំ</div>
      <p class="login__tag">គ្រប់គ្រងចំណូល-ចំណាយ និងបំណុលរបស់អ្នក</p>

      @if (tg.isTelegram) {
        <button class="btn" (click)="retry()" [disabled]="busy()">
          {{ busy() ? 'កំពុងចូល…' : 'ចូលប្រើ' }}
        </button>
      } @else {
        <p class="login__hint">
          សូមបើកកម្មវិធីនេះតាមរយៈ Telegram Mini App ដើម្បីចូលប្រើ។
        </p>
      }
      @if (err()) { <p class="login__err">{{ err() }}</p> }
      @if (auth.lastError) { <p class="login__diag">{{ auth.lastError }}</p> }
    </div>
  `,
  styles: [`
    .login { display:flex; flex-direction:column; align-items:center; justify-content:center;
      min-height:var(--app-height); padding:var(--space-5); text-align:center; gap:var(--space-3); }
    .login__brand { font-size:34px; font-weight:600; }
    .login__tag { color:var(--text-muted); max-width:28ch; }
    .login__hint { color:var(--text-muted); max-width:30ch; }
    .login__err { color:var(--danger); }
    .login__diag { color:var(--text-muted); font-size:12px; font-family:monospace;
      max-width:34ch; word-break:break-word; }
    .btn { margin-top:var(--space-3); background:var(--accent); color:var(--accent-text);
      border:none; border-radius:var(--radius-md); padding:14px 28px; font-size:16px;
      font-weight:500; cursor:pointer; }
  `],
})
export class LoginComponent {
  protected auth = inject(AuthService);
  protected tg = inject(TelegramService);
  private router = inject(Router);

  protected busy = signal(false);
  protected err = signal<string | null>(null);

  async retry(): Promise<void> {
    this.busy.set(true);
    this.err.set(null);
    const ok = await this.auth.login();
    this.busy.set(false);
    if (ok) this.router.navigateByUrl('/home');
    else this.err.set('ការចូលប្រើបរាជ័យ។ សូមព្យាយាមម្ដងទៀត។');
  }
}
