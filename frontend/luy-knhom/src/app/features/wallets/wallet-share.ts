import { Component, inject, signal, ChangeDetectionStrategy } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { ApiService } from '../../core/api.service';
import { TelegramService } from '../../core/telegram.service';

/** Full page: /wallets/:id/share — invite a Telegram user to co-manage a wallet. */
@Component({
  selector: 'app-wallet-share',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule],
  template: `
    <header class="ah">
      <button class="ah__back" (click)="back()" aria-label="back">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" width="20" height="20"><polyline points="15 18 9 12 15 6"/></svg>
      </button>
      <h1 class="ah__title">ចែករំលែកកាបូប</h1>
      <span style="width:40px"></span>
    </header>

    <div class="form-group">
      <label>ឈ្មោះអ្នកប្រើប្រាស់ Telegram (&#64;username)</label>
      <input class="field" [(ngModel)]="username" placeholder="&#64;username" />
    </div>

    @if (err()) { <p class="err">{{ err() }}</p> }

    <button class="save" [disabled]="!username.trim() || busy()" (click)="share()">
      {{ busy() ? 'កំពុងចែករំលែក…' : 'ចែករំលែក' }}
    </button>
  `,
  styles: [`
    :host { display:block; padding:var(--space-4); max-width:600px; margin:0 auto; width:100%; }
    .ah { display:flex; align-items:center; justify-content:space-between; margin-bottom:var(--space-4); }
    .ah__title { font-size:17px; font-weight:600; }
    .ah__back {
      display:flex; align-items:center; justify-content:center; width:40px; height:40px;
      border:0.5px solid var(--hairline); background:var(--surface); border-radius:50%;
      color:var(--text); cursor:pointer; transition:background .15s ease, transform .12s ease;
    }
    .ah__back:active { transform:scale(0.94); background:var(--bg); }

    .form-group { margin-bottom:var(--space-4); }
    .form-group label { display:block; font-size:12.5px; color:var(--text-muted); margin-bottom:var(--space-2); }
    .err { color:var(--danger); font-size:13px; margin:0 0 var(--space-2); }

    .save {
      width:100%; margin-top:var(--space-5); background:var(--accent); color:var(--accent-text);
      border:none; border-radius:var(--radius-md); padding:15px; font-size:15px; font-weight:600;
      cursor:pointer; font-family:var(--font-app); transition:opacity 0.15s;
    }
    .save:disabled { opacity:0.45; cursor:not-allowed; }
  `],
})
export class WalletShareComponent {
  private api = inject(ApiService);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private tg = inject(TelegramService);

  private id = Number(this.route.snapshot.paramMap.get('id'));
  protected username = '';
  protected busy = signal(false);
  protected err = signal<string | null>(null);

  back(): void {
    this.router.navigateByUrl('/wallets');
  }

  share(): void {
    if (!this.username.trim()) { this.err.set('សូមបញ្ចូលឈ្មោះអ្នកប្រើប្រាស់ Telegram'); return; }
    this.busy.set(true);
    this.err.set(null);
    this.api.shareWallet(this.id, this.username.trim()).subscribe({
      next: () => { this.busy.set(false); this.tg.haptic(); this.back(); },
      error: (e) => { this.busy.set(false); this.err.set(e?.error?.error || 'មិនអាចចែករំលែកបានទេ'); },
    });
  }
}
