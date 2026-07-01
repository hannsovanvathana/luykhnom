import { Component, OnInit, inject, signal, ChangeDetectionStrategy } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';
import { ApiService } from '../../core/api.service';
import { TelegramService } from '../../core/telegram.service';
import { Currency } from '../../core/models';
import { toMinor } from '../../core/money';

const WALLET_ICONS: Record<string, string> = {
  cash:   `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" width="22" height="22"><rect x="2" y="6" width="20" height="12" rx="2"/><circle cx="12" cy="12" r="2.5"/><path d="M6 12h.01M18 12h.01"/></svg>`,
  bank:   `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" width="22" height="22"><path d="M3 10l9-6 9 6"/><path d="M5 10v9M19 10v9M9 10v9M15 10v9"/><path d="M3 21h18"/></svg>`,
  card:   `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" width="22" height="22"><rect x="2" y="5" width="20" height="14" rx="2"/><path d="M2 10h20"/></svg>`,
  wallet: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" width="22" height="22"><path d="M21 12V7H5a2 2 0 010-4h14v4"/><path d="M3 5v14a2 2 0 002 2h16v-5"/><path d="M18 12a2 2 0 000 4h4v-4z"/></svg>`,
  coins:  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" width="22" height="22"><circle cx="8" cy="8" r="6"/><path d="M18.09 10.37A6 6 0 1 1 10.34 18"/><path d="M7 6h1v4"/><path d="m16.71 13.88.7.71-2.82 2.82"/></svg>`,
  mobile: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" width="22" height="22"><rect x="5" y="2" width="14" height="20" rx="2.5"/><path d="M11 18h2"/></svg>`,
  qr:     `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" width="22" height="22"><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><path d="M14 14h3v3"/><path d="M21 14v7h-7"/></svg>`,
  safe:   `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" width="22" height="22"><rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="13" cy="12" r="3.5"/><path d="M13 9.5v.01M13 14.5v.01M10.5 12h.01M15.5 12h.01"/><path d="M6 20v1M18 20v1"/></svg>`,
  gift:   `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" width="22" height="22"><rect x="3" y="8" width="18" height="4" rx="1"/><path d="M12 8v13"/><path d="M19 12v7a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-7"/><path d="M12 8S10.5 3 8 3a2.5 2.5 0 0 0 0 5"/><path d="M12 8s1.5-5 4-5a2.5 2.5 0 0 1 0 5"/></svg>`,
};

/** Full page for both /wallets/new and /wallets/:id/edit — one component, one route pattern. */
@Component({
  selector: 'app-wallet-form',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule],
  template: `
    <header class="ah">
      <button class="ah__back" (click)="back()" aria-label="back">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" width="20" height="20"><polyline points="15 18 9 12 15 6"/></svg>
      </button>
      <h1 class="ah__title">{{ editId() ? 'កែកាបូប' : 'កាបូបថ្មី' }}</h1>
      <span style="width:40px"></span>
    </header>

    <div class="form-group">
      <label>ឈ្មោះ</label>
      <input class="field" [(ngModel)]="fName" placeholder="ឧ. សាច់ប្រាក់ / ABA / Wing" />
    </div>

    @if (!editId()) {
      <div class="form-group">
        <label>សមតុល្យដើម (ស្រេចចិត្ត)</label>
        <div class="input-with-cur">
          <input class="field" type="number" inputmode="decimal" [(ngModel)]="fOpening" placeholder="0" />
          <select class="field cur-select" [(ngModel)]="fCurrency">
            <option value="KHR">៛ KHR</option>
            <option value="USD">$ USD</option>
          </select>
        </div>
      </div>
    }

    <div class="form-group">
      <label>រូបតំណាង</label>
      <div class="icon-picker">
        @for (k of iconKeys; track k) {
          <button class="icon-opt" [class.icon-opt--on]="fIcon === k" (click)="fIcon = k" [innerHTML]="icon(k)"></button>
        }
      </div>
    </div>

    @if (err()) { <p class="err">{{ err() }}</p> }

    <button class="save" [disabled]="!fName.trim() || busy()" (click)="save()">
      {{ busy() ? 'កំពុងរក្សាទុក…' : 'រក្សាទុក' }}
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
    .input-with-cur { display:flex; gap:var(--space-2); }
    .cur-select { width:84px; flex-shrink:0; }
    .icon-picker { display:grid; grid-template-columns:repeat(auto-fill, minmax(48px, 1fr)); gap:var(--space-2); }
    .icon-opt { width:100%; aspect-ratio:1; height:auto; min-height:48px; border-radius:12px; border:1px solid var(--hairline); background:var(--surface); color:var(--text-muted); display:flex; align-items:center; justify-content:center; cursor:pointer; }
    .icon-opt--on { border-color:var(--accent); color:var(--accent); background:var(--accent-soft); }
    .err { color:var(--danger); font-size:13px; margin:0 0 var(--space-2); }

    .save {
      width:100%; margin-top:var(--space-5); background:var(--accent); color:var(--accent-text);
      border:none; border-radius:var(--radius-md); padding:15px; font-size:15px; font-weight:600;
      cursor:pointer; font-family:var(--font-app); transition:opacity 0.15s;
    }
    .save:disabled { opacity:0.45; cursor:not-allowed; }
  `],
})
export class WalletFormComponent implements OnInit {
  private api = inject(ApiService);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private tg = inject(TelegramService);
  private sanitizer = inject(DomSanitizer);

  protected readonly iconKeys = Object.keys(WALLET_ICONS);
  protected fName = '';
  protected fIcon = 'cash';
  protected fOpening: number | null = null;
  protected fCurrency: Currency = 'KHR';
  protected editId = signal<number | null>(null);
  protected busy = signal(false);
  protected err = signal<string | null>(null);

  icon(key: string): SafeHtml {
    return this.sanitizer.bypassSecurityTrustHtml(WALLET_ICONS[key] ?? WALLET_ICONS['wallet']);
  }

  ngOnInit(): void {
    const idParam = this.route.snapshot.paramMap.get('id');
    if (idParam) {
      const id = Number(idParam);
      this.editId.set(id);
      this.api.listWallets().subscribe({
        next: (ws) => {
          const w = ws.find((x) => x.id === id);
          if (w) {
            this.fName = w.name;
            this.fIcon = this.iconKeys.includes(w.icon) ? w.icon : 'wallet';
          }
        },
        error: () => {},
      });
    }
  }

  back(): void {
    this.router.navigateByUrl('/wallets');
  }

  save(): void {
    if (!this.fName.trim()) { this.err.set('សូមបញ្ចូលឈ្មោះ'); return; }
    this.busy.set(true);
    this.err.set(null);

    const id = this.editId();
    if (id != null) {
      this.api.updateWallet(id, { name: this.fName.trim(), icon: this.fIcon }).subscribe({
        next: () => { this.busy.set(false); this.tg.haptic(); this.back(); },
        error: (e) => { this.busy.set(false); this.err.set(e?.error?.error || 'រក្សាទុកមិនបាន'); },
      });
      return;
    }

    const opening = Number(this.fOpening) || 0;
    this.api.createWallet({
      name: this.fName.trim(),
      icon: this.fIcon,
      openingBalanceMinor: opening > 0 ? toMinor(opening, this.fCurrency) : 0,
      currency: this.fCurrency,
    }).subscribe({
      next: () => { this.busy.set(false); this.tg.haptic(); this.back(); },
      error: (e) => { this.busy.set(false); this.err.set(e?.error?.error || 'រក្សាទុកមិនបាន'); },
    });
  }
}
