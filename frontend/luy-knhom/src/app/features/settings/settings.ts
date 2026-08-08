import { Component, OnInit, inject, signal, ChangeDetectionStrategy } from '@angular/core';
import { Router } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { ApiService } from '../../core/api.service';
import { AuthService } from '../../core/auth.service';
import { PrefsService } from '../../core/prefs.service';
import { TelegramService } from '../../core/telegram.service';
import { PinLockComponent } from '../shell/pin-lock';
import { Currency, Preset } from '../../core/models';
import { financeMonthKey } from '../../core/finance-date';
import { toMinor } from '../../core/money';

/** Editable preset row — amount in display units (riel / dollars), not minor. */
interface PresetRow { label: string; amount: number | null; currency: Currency; }

@Component({
  selector: 'app-settings',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, PinLockComponent],
  template: `
    <header><h1 class="sh__t">កំណត់</h1></header>

    <section class="card">
      <div class="card__row hairline-b">
        <span class="k">ឈ្មោះ</span>
        <span class="v">{{ auth.user()?.displayName }}</span>
      </div>
      <div class="card__row hairline-b">
        <span class="k">Username</span>
        <span class="v">{{ auth.user()?.username || '—' }}</span>
      </div>
      <div class="card__row">
        <span class="k">Gamification Level</span>
        <span class="v" style="color:var(--accent);">LVL {{ auth.user()?.level }} ({{ auth.user()?.xp }} XP)</span>
      </div>
    </section>

    <section class="card">
      <button class="nav-row hairline-b" (click)="go('/wallets')">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" width="20" height="20"><path d="M21 12V7H5a2 2 0 010-4h14v4"/><path d="M3 5v14a2 2 0 002 2h16v-5"/><path d="M18 12a2 2 0 000 4h4v-4z"/></svg>
        <span class="nav-row__l">កាបូប (Wallets)</span>
        <svg class="nav-row__chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" width="16" height="16"><polyline points="9 18 15 12 9 6"/></svg>
      </button>

      <button class="nav-row" (click)="go('/gifts')">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" width="20" height="20"><polyline points="20 12 20 22 4 22 4 12"/><rect x="2" y="7" width="20" height="5"/><line x1="12" y1="22" x2="12" y2="7"/><path d="M12 7H7.5a2.5 2.5 0 010-5C11 2 12 7 12 7z"/><path d="M12 7h4.5a2.5 2.5 0 000-5C13 2 12 7 12 7z"/></svg>
        <span class="nav-row__l">គ្រឿងជំនួន (Gifts)</span>
        <svg class="nav-row__chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" width="16" height="16"><polyline points="9 18 15 12 9 6"/></svg>
      </button>

    </section>

    <h2 class="lbl">សុវត្ថិភាព និងទិន្នន័យ</h2>
    <section class="card">
      <div class="card__row hairline-b" style="align-items:center;">
        <span class="k">AI Voice Roasting</span>
        <button class="save" [style.background]="auth.user()?.roastMode ? 'var(--danger)' : 'var(--accent)'" style="color:#fff;" (click)="toggleRoastMode()" [disabled]="busy()">
          {{ auth.user()?.roastMode ? 'បិទ' : 'បើក' }}
        </button>
      </div>
      <div class="card__row hairline-b" style="align-items:center;">
        <span class="k">PIN Lock</span>
        @if (prefs.pin()) {
          <button class="save" style="background:var(--danger);color:#fff;" (click)="clearPin()">បិទ</button>
        } @else {
          <button class="save" (click)="showPinSetup.set(true)">បើក</button>
        }
      </div>
      <div class="card__row hairline-b" style="align-items:center;">
        <span class="k">ទីតាំង (Location)</span>
        <button class="save" [style.background]="prefs.locationEnabled() ? 'var(--accent)' : 'var(--danger)'" style="color:#fff;" (click)="prefs.setLocationEnabled(!prefs.locationEnabled())">
          {{ prefs.locationEnabled() ? 'បើក' : 'បិទ' }}
        </button>
      </div>
      <button class="nav-row" (click)="exportCsv()">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" width="20" height="20"><path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
        <span class="nav-row__l">ទាញយកទិន្នន័យ (CSV)</span>
      </button>
    </section>

    <h2 class="lbl">ប្រើប្រាស់ប្រចាំថ្ងៃ</h2>
    <section class="daily">
      <div class="daily__sub">ប៊ូតុងកត់ត្រារហ័ស — បង្ហាញក្នុងទំព័របន្ថែម និង Bot (/quick)</div>
      @for (row of presetRows; track $index; let i = $index) {
        <div class="preset-row">
          <input class="pfield pfield--label" [(ngModel)]="row.label" placeholder="ឈ្មោះ ឧ. កាហ្វេ" />
          <input class="pfield pfield--amt" type="number" inputmode="decimal" [(ngModel)]="row.amount" placeholder="4000" />
          <button class="pcur" type="button" (click)="togglePresetCurrency(i)">{{ row.currency === 'KHR' ? '៛' : '$' }}</button>
          <button class="pdel" type="button" (click)="removePreset(i)" aria-label="លុប">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" width="15" height="15"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
          </button>
        </div>
      }
      @if (presetRows.length < 8) {
        <button class="padd" type="button" (click)="addPreset()">+ បន្ថែមប៊ូតុង</button>
      }

      <div class="daily__row hairline-b" style="border-top:0.5px solid var(--hairline); margin-top:var(--space-3); padding-top:var(--space-3);">
        <div>
          <div class="daily__k">ដែនកំណត់ចំណាយប្រចាំថ្ងៃ (រៀល)</div>
          <div class="daily__hint">ទុកទទេ = បិទ · Bot នឹងព្រមានពេលចាយលើស</div>
        </div>
        <input class="pfield pfield--limit" type="number" inputmode="numeric" [(ngModel)]="dailyLimit" placeholder="—" />
      </div>

      <div class="daily__row">
        <div>
          <div class="daily__k">សង្ខេបប្រចាំថ្ងៃពី Bot</div>
          <div class="daily__hint">សង្ខេបព្រឹក និងរំលឹកល្ងាច</div>
        </div>
        <button class="save" type="button"
          [style.background]="digestOn ? 'var(--accent)' : 'var(--danger)'" style="color:#fff;"
          (click)="digestOn = !digestOn">
          {{ digestOn ? 'បើក' : 'បិទ' }}
        </button>
      </div>

      <button class="daily__save" type="button" (click)="saveDaily()" [disabled]="busy()">
        {{ busy() ? 'កំពុងរក្សាទុក…' : 'រក្សាទុកការកំណត់ប្រចាំថ្ងៃ' }}
      </button>
      @if (dailySaved()) {
        <p class="ok" style="margin-top:var(--space-2);">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" width="14" height="14"><polyline points="20 6 9 17 4 12"/></svg>
          បានរក្សាទុក
        </p>
      }
      @if (dailyErr()) { <p class="rate-err" style="margin-top:var(--space-2);">{{ dailyErr() }}</p> }
    </section>

    <h2 class="lbl">ពណ៌ (Theme)</h2>
    <section class="card" style="padding: var(--space-4); display: flex; gap: var(--space-3); margin-bottom: var(--space-4);">
      <button class="theme-btn" [class.theme-btn--on]="prefs.themeColor() === '#34C759'" style="background: #34C759" (click)="prefs.setTheme('#34C759')"></button>
      <button class="theme-btn" [class.theme-btn--on]="prefs.themeColor() === '#007aff'" style="background: #007aff" (click)="prefs.setTheme('#007aff')"></button>
      <button class="theme-btn" [class.theme-btn--on]="prefs.themeColor() === '#ff2d55'" style="background: #ff2d55" (click)="prefs.setTheme('#ff2d55')"></button>
      <button class="theme-btn" [class.theme-btn--on]="prefs.themeColor() === '#5856d6'" style="background: #5856d6" (click)="prefs.setTheme('#5856d6')"></button>
    </section>

    <h2 class="lbl">អត្រាប្ដូរប្រាក់</h2>
    <section class="rate">
      <div class="rate__row">
        <span class="rate__lead">1 ដុល្លារ</span>
        <span class="rate__eq">=</span>
        <input class="rate__in" type="number" inputmode="numeric" [(ngModel)]="rate" placeholder="4100" />
        <span class="rate__unit">រៀល</span>
      </div>
      <button class="rate__save" (click)="saveRate()" [disabled]="busy()">
        {{ busy() ? 'កំពុងរក្សាទុក…' : 'រក្សាទុក' }}
      </button>
      @if (rateSaved()) {
        <p class="ok rate__msg">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" width="14" height="14"><polyline points="20 6 9 17 4 12"/></svg>
          បានរក្សាទុក
        </p>
      }
      @if (rateErr()) { <p class="rate-err rate__msg">{{ rateErr() }}</p> }
    </section>
    <p class="hint">ប្រើសម្រាប់បម្លែង USD និង KHR ក្នុងរបាយការណ៍ និងប្រតិបត្តិការ USD។</p>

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

    @if (showPinSetup()) {
      <app-pin-lock mode="set" (done)="showPinSetup.set(false)" (cancel)="showPinSetup.set(false)" />
    }
  `,
  styles: [`
    :host { display:block; padding:var(--space-4); max-width:600px; margin:0 auto; width:100%; }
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

    /* Daily-use card: preset editor + daily limit + digest toggle */
    .daily { background:var(--surface); border:0.5px solid var(--hairline); border-radius:var(--radius-md); padding:var(--space-4); margin-bottom:var(--space-4); }
    .daily__sub { font-size:12.5px; color:var(--text-muted); margin-bottom:var(--space-3); line-height:1.7; }
    .preset-row { display:flex; gap:var(--space-2); margin-bottom:var(--space-2); align-items:center; }
    .pfield {
      background:var(--bg); border:0.5px solid var(--hairline); border-radius:var(--radius-md);
      padding:10px var(--space-3); min-height:44px; font-size:16px; font-family:var(--font-app);
      color:var(--text); outline:none; min-width:0;
    }
    .pfield:focus { border-color:var(--accent); }
    .pfield--label { flex:1.4; }
    .pfield--amt { flex:1; text-align:right; font-variant-numeric:tabular-nums; }
    .pfield--limit { width:120px; text-align:right; font-variant-numeric:tabular-nums; flex-shrink:0; }
    .pcur {
      flex:0 0 auto; width:40px; min-height:44px; border:0.5px solid var(--hairline); border-radius:var(--radius-md);
      background:transparent; color:var(--accent); font-size:15px; font-weight:600; cursor:pointer; font-family:var(--font-app);
    }
    .pdel {
      flex:0 0 auto; width:34px; min-height:44px; border:none; background:transparent;
      color:var(--text-muted); cursor:pointer; display:flex; align-items:center; justify-content:center;
    }
    .padd {
      width:100%; padding:10px; margin-top:var(--space-1); border:0.5px dashed var(--hairline);
      border-radius:var(--radius-md); background:transparent; color:var(--accent);
      font-size:13px; font-weight:500; cursor:pointer; font-family:var(--font-app);
    }
    .daily__row { display:flex; align-items:center; justify-content:space-between; gap:var(--space-3); padding:var(--space-3) 0; }
    .daily__k { font-size:14px; font-weight:500; color:var(--text); }
    .daily__hint { font-size:12px; color:var(--text-muted); margin-top:2px; line-height:1.7; }
    .daily__save {
      width:100%; margin-top:var(--space-2); background:var(--accent); color:var(--accent-text);
      border:none; border-radius:var(--radius-md); padding:13px; min-height:46px;
      font-weight:600; font-size:14px; cursor:pointer; font-family:var(--font-app);
      transition:opacity .15s ease;
    }
    .daily__save:disabled { opacity:.5; cursor:not-allowed; }

    /* Exchange-rate card: "1 ដុល្លារ = [ 4100 ] រៀល" + full-width save */
    .rate { background:var(--surface); border:0.5px solid var(--hairline); border-radius:var(--radius-md); padding:var(--space-4); margin-bottom:var(--space-2); }
    .rate__row { display:flex; align-items:center; gap:var(--space-2); }
    .rate__lead, .rate__unit { font-size:15px; font-weight:600; color:var(--text); white-space:nowrap; flex:0 0 auto; }
    .rate__eq { font-size:18px; color:var(--text-muted); font-weight:500; flex:0 0 auto; }
    .rate__in {
      flex:1; min-width:0; background:var(--bg); border:0.5px solid var(--hairline);
      border-radius:var(--radius-md); padding:12px; font-size:20px; font-weight:600;
      text-align:center; font-variant-numeric:tabular-nums; color:var(--text);
      outline:none; font-family:var(--font-app);
    }
    .rate__in:focus { border-color:var(--accent); }
    .rate__save {
      width:100%; margin-top:var(--space-3); background:var(--accent); color:var(--accent-text);
      border:none; border-radius:var(--radius-md); padding:13px; min-height:46px;
      font-weight:600; font-size:14px; cursor:pointer; font-family:var(--font-app);
      transition:opacity .15s ease;
    }
    .rate__save:disabled { opacity:.5; cursor:not-allowed; }
    .rate__msg { margin-top:var(--space-3); margin-bottom:0; }
    .rate-err { color:var(--danger); font-size:12.5px; line-height:1.6; }
    .ok { color:var(--success); display:flex; align-items:center; gap:5px; font-size:13px; }
    .logout { width:100%; margin-top:var(--space-6); background:transparent; color:var(--danger);
      border:0.5px solid var(--hairline); border-radius:var(--radius-md); padding:13px; font-weight:500; cursor:pointer; font-family:var(--font-app); }
    .theme-btn { width: 36px; height: 36px; border-radius: 50%; border: none; cursor: pointer; opacity: 0.5; transition: opacity 0.2s; }
    .theme-btn--on { opacity: 1; border: 2px solid var(--text); }
  `],
})
export class SettingsComponent implements OnInit {
  private api = inject(ApiService);
  protected auth = inject(AuthService);
  protected prefs = inject(PrefsService);
  private tg = inject(TelegramService);
  private router = inject(Router);

  protected bakong = '';
  protected rate = 4100;
  protected busy = signal(false);
  protected saved = signal(false);
  protected rateSaved = signal(false);
  protected rateErr = signal<string | null>(null);
  protected showPinSetup = signal(false);

  // Daily-use settings (presets / limit / digest)
  protected presetRows: PresetRow[] = [];
  protected dailyLimit: number | null = null;
  protected digestOn = true;
  protected dailySaved = signal(false);
  protected dailyErr = signal<string | null>(null);

  ngOnInit(): void {
    this.api.me().subscribe({
      next: (u) => {
        this.auth.setUser(u);
        this.bakong = u.bakongAccountId || '';
        this.rate = u.usdToKhrRate || 4100;
      },
      error: () => { /* non-fatal — keep defaults rather than crashing the page */ },
    });
    this.api.getPreferences().subscribe({
      next: (p) => {
        this.presetRows = p.presets.map((x) => ({
          label: x.label,
          amount: x.currency === 'USD' ? x.amountMinor / 100 : x.amountMinor,
          currency: x.currency,
        }));
        this.dailyLimit = p.dailyLimitMinor;
        this.digestOn = p.enableDailyDigest;
      },
      error: () => { /* non-fatal — editor starts empty */ },
    });
  }

  addPreset(): void {
    if (this.presetRows.length >= 8) return;
    this.presetRows = [...this.presetRows, { label: '', amount: null, currency: 'KHR' }];
  }

  removePreset(i: number): void {
    this.presetRows = this.presetRows.filter((_, idx) => idx !== i);
  }

  togglePresetCurrency(i: number): void {
    const row = this.presetRows[i];
    if (row) row.currency = row.currency === 'KHR' ? 'USD' : 'KHR';
  }

  saveDaily(): void {
    this.dailySaved.set(false);
    this.dailyErr.set(null);

    const presets: Preset[] = this.presetRows
      .filter((r) => r.label.trim() && r.amount != null && r.amount > 0)
      .map((r) => ({
        label: r.label.trim(),
        amountMinor: toMinor(r.amount!, r.currency),
        currency: r.currency,
      }));

    const limit = Number(this.dailyLimit);
    this.busy.set(true);
    this.api.updatePreferences({
      presets,
      enableDailyDigest: this.digestOn,
      ...(limit > 0 ? { dailyLimitMinor: Math.round(limit) } : { clearDailyLimit: true }),
    }).subscribe({
      next: (p) => {
        this.busy.set(false);
        this.dailySaved.set(true);
        this.dailyLimit = p.dailyLimitMinor;
        this.tg.haptic();
      },
      error: (e) => {
        this.busy.set(false);
        this.dailyErr.set(e?.error?.error || 'រក្សាទុកមិនបាន — សូមព្យាយាមម្ដងទៀត');
      },
    });
  }

  saveRate(): void {
    const r = Number(this.rate);
    this.rateErr.set(null);
    this.rateSaved.set(false);
    if (!r || r < 1000 || r > 100000) {
      this.rateErr.set('អត្រាប្ដូរប្រាក់ត្រូវនៅចន្លោះ 1000 និង 100000');
      return;
    }
    this.busy.set(true);
    this.api.setExchangeRate(r).subscribe({
      next: (u) => {
        this.auth.setUser(u);
        this.rate = u.usdToKhrRate;
        this.busy.set(false);
        this.rateSaved.set(true);
        this.tg.haptic();
      },
      error: (e) => {
        this.busy.set(false);
        const status = e?.status ?? 0;
        if (status === 404) {
          this.rateErr.set('មុខងារនេះមិនទាន់មាននៅម៉ាស៊ីនមេ — សូម restart backend (404)');
        } else if (status === 401) {
          this.rateErr.set('សូមចូលប្រើឡើងវិញ (401)');
        } else if (status === 0) {
          this.rateErr.set('ភ្ជាប់ម៉ាស៊ីនមេមិនបាន (network)');
        } else {
          this.rateErr.set(e?.error?.error || `រក្សាទុកមិនបាន (${status})`);
        }
      },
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

  toggleRoastMode(): void {
    this.busy.set(true);
    this.api.toggleRoastMode().subscribe({
      next: (u) => {
        this.auth.setUser(u);
        this.busy.set(false);
      },
      error: () => this.busy.set(false)
    });
  }

  go(path: string): void {
    this.router.navigateByUrl(path);
  }

  async clearPin(): Promise<void> {
    if (await this.tg.confirm('តើអ្នកពិតជាចង់បិទ PIN Lock មែនទេ?')) {
      await this.prefs.setPin(null);
    }
  }

  exportCsv() {
    const month = financeMonthKey();
    this.api.exportTransactionsCsv(month).subscribe({
      next: (blob) => {
        const url = window.URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `LuyKnhom_${month}.csv`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        window.URL.revokeObjectURL(url);
      },
      error: () => { this.tg.alert('នាំចេញមិនបាន'); },
    });
  }

  logout(): void {
    this.auth.logout();
    this.router.navigateByUrl('/login');
  }
}
