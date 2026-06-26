import { Component, OnInit, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { ApiService } from '../../core/api.service';
import { AuthService } from '../../core/auth.service';

@Component({
  selector: 'app-settings',
  imports: [FormsModule],
  template: `
    <header class="sh"><h1 class="sh__t">កំណត់</h1></header>

    <section class="card">
      <div class="card__row hairline-b">
        <span class="k">ឈ្មោះ</span>
        <span class="v">{{ auth.user()?.displayName }}</span>
      </div>
      <div class="card__row">
        <span class="k">Username</span>
        <span class="v">{{ auth.user()?.username || '—' }}</span>
      </div>
    </section>

    <section class="card">
      <button class="nav-row hairline-b" (click)="go('/wallets')">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" width="20" height="20"><path d="M21 12V7H5a2 2 0 010-4h14v4"/><path d="M3 5v14a2 2 0 002 2h16v-5"/><path d="M18 12a2 2 0 000 4h4v-4z"/></svg>
        <span class="nav-row__l">កាបូប (Wallets)</span>
        <svg class="nav-row__chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" width="16" height="16"><polyline points="9 18 15 12 9 6"/></svg>
      </button>
      <button class="nav-row" (click)="go('/tontine')">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" width="20" height="20"><circle cx="9" cy="9" r="3"/><circle cx="15" cy="15" r="3"/><path d="M3.6 9a9 9 0 0114.8-3.2M20.4 15A9 9 0 015.6 18.2"/></svg>
        <span class="nav-row__l">ឆេតៀម (Tontine)</span>
        <svg class="nav-row__chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" width="16" height="16"><polyline points="9 18 15 12 9 6"/></svg>
      </button>
    </section>

    <h2 class="lbl">គណនី Bakong (សម្រាប់ KHQR)</h2>
    <div class="field-row">
      <input class="field" [(ngModel)]="bakong" placeholder="name@bank" />
      <button class="save" (click)="saveBakong()" [disabled]="busy()">រក្សាទុក</button>
    </div>
    <p class="hint">ឧ. sovannvathana&#64;aclb — ប្រើដើម្បីបង្កើត KHQR ទារប្រាក់។</p>
    @if (saved()) {
      <p class="ok">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" width="14" height="14"><polyline points="20 6 9 17 4 12"/></svg>
        បានរក្សាទុក
      </p>
    }

    <button class="logout" (click)="logout()">ចាកចេញ</button>
  `,
  styles: [`
    :host { display:block; padding:var(--space-4); }
    .sh__t { font-size:22px; font-weight:600; margin-bottom:var(--space-4); }
    .card { background:var(--surface); border-radius:var(--radius-md); padding:0 var(--space-4); margin-bottom:var(--space-4); }
    .card__row { display:flex; justify-content:space-between; padding:var(--space-3) 0; }
    .card__row:last-child { border-bottom:none; }
    .k { color:var(--text-muted); }
    .v { font-weight:500; }
    .nav-row { display:flex; align-items:center; gap:var(--space-3); width:100%; padding:var(--space-3) 0; background:none; border:none; cursor:pointer; font-family:var(--font-app); color:var(--text); }
    .nav-row__l { flex:1; text-align:left; font-size:14.5px; font-weight:500; }
    .nav-row__chev { color:var(--text-muted); opacity:0.5; }
    .nav-row svg:first-child { color:var(--accent); }
    .lbl { font-size:13px; color:var(--text-muted); font-weight:500; margin-bottom:var(--space-2); }
    .field-row { display:flex; gap:var(--space-2); }
    .field { flex:1; background:var(--surface); border:0.5px solid var(--hairline);
      border-radius:var(--radius-md); padding:12px; font-family:var(--font-app); color:var(--text); }
    .save { padding:0 var(--space-4); border:none; border-radius:var(--radius-md);
      background:var(--accent); color:var(--accent-text); font-weight:500; cursor:pointer; }
    .hint { color:var(--text-muted); font-size:12px; margin-top:var(--space-2); }
    .ok { color:var(--success); display:flex; align-items:center; gap:5px; font-size:13px; }
    .logout { width:100%; margin-top:var(--space-6); background:transparent; color:var(--danger);
      border:0.5px solid var(--hairline); border-radius:var(--radius-md); padding:13px; font-weight:500; cursor:pointer; font-family:var(--font-app); }
  `],
})
export class SettingsComponent implements OnInit {
  private api = inject(ApiService);
  protected auth = inject(AuthService);
  private router = inject(Router);

  protected bakong = '';
  protected busy = signal(false);
  protected saved = signal(false);

  ngOnInit(): void {
    this.api.me().subscribe((u) => {
      this.auth.setUser(u);
      this.bakong = u.bakongAccountId || '';
    });
  }

  saveBakong(): void {
    if (!this.bakong.trim()) return;
    this.busy.set(true);
    this.saved.set(false);
    this.api.setBakongAccount(this.bakong.trim()).subscribe({
      next: (u) => {
        this.auth.setUser(u);
        this.busy.set(false);
        this.saved.set(true);
      },
      error: () => this.busy.set(false),
    });
  }

  go(path: string): void {
    this.router.navigateByUrl(path);
  }

  logout(): void {
    this.auth.logout();
    this.router.navigateByUrl('/login');
  }
}
