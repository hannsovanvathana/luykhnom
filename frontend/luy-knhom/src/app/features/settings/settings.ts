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

  logout(): void {
    this.auth.logout();
    this.router.navigateByUrl('/login');
  }
}
