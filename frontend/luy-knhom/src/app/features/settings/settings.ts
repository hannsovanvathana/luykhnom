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
import type { OptionalFeatureKey } from '../../core/feature-visibility';

/** Editable preset row — amount in display units (riel / dollars), not minor. */
interface PresetRow {
  label: string;
  amount: number | null;
  currency: Currency;
}

interface FeatureOption {
  key: OptionalFeatureKey;
  title: string;
  description: string;
}

const FEATURE_OPTIONS: readonly FeatureOption[] = [
  { key: 'products', title: 'កត់ត្រាទំនិញរហ័ស', description: 'រក្សាទុកទំនិញ និងកត់ចំណាយដោយចុចម្ដង' },
  { key: 'goals', title: 'គោលដៅសន្សំ', description: 'តាមដានប្រាក់សម្រាប់គោលដៅនីមួយៗ' },
  { key: 'budgets', title: 'ថវិកាតាមប្រភេទ', description: 'កំណត់ដែនចំណាយតាមប្រភេទ' },
  { key: 'cashflow', title: 'ការព្យាករណ៍ចំណាយ', description: 'មើលទិសដៅចំណាយរហូតដល់ចុងខែ' },
  { key: 'khqr', title: 'ទទួលប្រាក់ KHQR', description: 'បង្កើត QR សម្រាប់ទទួលប្រាក់' },
  { key: 'scan', title: 'ស្កេនវិក្កយបត្រ', description: 'អានទំនិញពីរូបថតវិក្កយបត្រ' },
  { key: 'gifts', title: 'កំណត់ត្រាអំណោយ', description: 'ចងចាំអំណោយដែលបានឱ្យ និងបានទទួល' },
  { key: 'tontine', title: 'តុងទីន', description: 'គ្រប់គ្រងវគ្គ និងសមាជិកតុងទីន' },
];

@Component({
  selector: 'app-settings',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, PinLockComponent],
  template: `
    <header class="settings-head">
      <div>
        <span>គណនី និងកម្មវិធី</span>
        <h1>ការកំណត់</h1>
      </div>
    </header>

    @if (profileLoadError() || preferencesLoadError()) {
      <div class="notice notice--error" role="alert">
        <span>{{ profileLoadError() || preferencesLoadError() }}</span>
        <button type="button" (click)="reloadSettings()" [disabled]="profileLoading() || preferencesLoading()">ព្យាយាមម្ដងទៀត</button>
      </div>
    }

    <section class="profile-card" aria-label="ព័ត៌មានគណនី">
      <div class="profile-card__avatar" aria-hidden="true">{{ profileInitial() }}</div>
      <div class="profile-card__main">
        <strong>{{ auth.user()?.displayName || 'LuyKnhom' }}</strong>
        <span>{{ auth.user()?.username ? '@' + auth.user()?.username : 'គណនី Telegram' }}</span>
      </div>
      <div class="profile-card__level">
        <strong>LVL {{ auth.user()?.level }}</strong>
        <span>{{ auth.user()?.xp }} XP</span>
      </div>
    </section>

    <h2 class="lbl">គ្រប់គ្រងលុយ</h2>
    <section class="card quick-links">
      <button class="nav-row" [class.hairline-b]="prefs.featureVisible('gifts') || prefs.featureVisible('tontine')" type="button" (click)="go('/wallets')">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" width="20" height="20">
          <path d="M21 12V7H5a2 2 0 010-4h14v4" />
          <path d="M3 5v14a2 2 0 002 2h16v-5" />
          <path d="M18 12a2 2 0 000 4h4v-4z" />
        </svg>
        <span class="nav-row__l">កាបូបលុយ</span>
        <svg class="nav-row__chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" width="16" height="16">
          <polyline points="9 18 15 12 9 6" />
        </svg>
      </button>

      @if (prefs.featureVisible('gifts')) {
      <button class="nav-row" [class.hairline-b]="prefs.featureVisible('tontine')" type="button" (click)="go('/gifts')">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" width="20" height="20">
          <polyline points="20 12 20 22 4 22 4 12" />
          <rect x="2" y="7" width="20" height="5" />
          <line x1="12" y1="22" x2="12" y2="7" />
          <path d="M12 7H7.5a2.5 2.5 0 010-5C11 2 12 7 12 7z" />
          <path d="M12 7h4.5a2.5 2.5 0 000-5C13 2 12 7 12 7z" />
        </svg>
        <span class="nav-row__l">អំណោយ</span>
        <svg class="nav-row__chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" width="16" height="16">
          <polyline points="9 18 15 12 9 6" />
        </svg>
      </button>
      }

      @if (prefs.featureVisible('tontine')) {
      <button class="nav-row" type="button" (click)="go('/tontine')">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" width="20" height="20">
          <circle cx="12" cy="12" r="9" />
          <path d="M12 7v5l3 2" />
          <path d="M8 3.9 5.5 2.5M16 3.9l2.5-1.4" />
        </svg>
        <span class="nav-row__l">តុងទីន</span>
        <svg class="nav-row__chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" width="16" height="16">
          <polyline points="9 18 15 12 9 6" />
        </svg>
      </button>
      }
    </section>

    <h2 class="lbl">សុវត្ថិភាព និង Bot</h2>
    <section class="card">
      <div class="setting-row hairline-b">
        <div class="setting-copy">
          <strong>ជំនួយការចំណាយ AI</strong>
          <span>ឱ្យ Bot ផ្ដល់មតិបែបត្រង់ៗអំពីការចំណាយរបស់អ្នក</span>
        </div>
        <button class="toggle" [class.toggle--on]="auth.user()?.roastMode" type="button" (click)="toggleRoastMode()" [disabled]="coachSaving()" [attr.aria-pressed]="auth.user()?.roastMode" aria-label="បើក ឬបិទជំនួយការចំណាយ AI">
          <span></span>
        </button>
      </div>
      <div class="setting-row hairline-b">
        <div class="setting-copy">
          <strong>PIN Lock</strong>
          <span>ការពារទិន្នន័យពេលបើក Mini App</span>
        </div>
        <button class="toggle" [class.toggle--on]="!!prefs.pin()" type="button" (click)="prefs.pin() ? clearPin() : showPinSetup.set(true)" [attr.aria-pressed]="!!prefs.pin()" aria-label="បើក ឬបិទ PIN Lock">
          <span></span>
        </button>
      </div>
      <div class="setting-row hairline-b">
        <div class="setting-copy">
          <strong>ទីតាំង</strong>
          <span>រក្សាទុកទីកន្លែងជាមួយប្រតិបត្តិការ</span>
        </div>
        <button class="toggle" [class.toggle--on]="prefs.locationEnabled()" type="button" (click)="toggleLocation()" [attr.aria-pressed]="prefs.locationEnabled()" aria-label="រក្សាទុកទីតាំងជាមួយប្រតិបត្តិការ">
          <span></span>
        </button>
      </div>
      <div class="setting-row theme-setting">
        <div class="setting-copy">
          <strong>ពណ៌កម្មវិធី</strong>
          <span>ជ្រើសពណ៌ដែលងាយមើលសម្រាប់អ្នក</span>
        </div>
        <div class="theme-options" role="group" aria-label="ជ្រើសពណ៌កម្មវិធី">
          <button class="theme-btn" type="button" aria-label="ពណ៌បៃតង" [attr.aria-pressed]="prefs.themeColor() === '#34C759'" [class.theme-btn--on]="prefs.themeColor() === '#34C759'" style="background:#34C759" (click)="setTheme('#34C759')"></button>
          <button class="theme-btn" type="button" aria-label="ពណ៌ខៀវ" [attr.aria-pressed]="prefs.themeColor() === '#007aff'" [class.theme-btn--on]="prefs.themeColor() === '#007aff'" style="background:#007aff" (click)="setTheme('#007aff')"></button>
          <button class="theme-btn" type="button" aria-label="ពណ៌ផ្កាឈូក" [attr.aria-pressed]="prefs.themeColor() === '#ff2d55'" [class.theme-btn--on]="prefs.themeColor() === '#ff2d55'" style="background:#ff2d55" (click)="setTheme('#ff2d55')"></button>
          <button class="theme-btn" type="button" aria-label="ពណ៌ស្វាយ" [attr.aria-pressed]="prefs.themeColor() === '#5856d6'" [class.theme-btn--on]="prefs.themeColor() === '#5856d6'" style="background:#5856d6" (click)="setTheme('#5856d6')"></button>
        </div>
      </div>
    </section>
    @if (coachErr()) {
      <p class="form-error" role="alert">{{ coachErr() }}</p>
    }

    <h2 class="lbl">ការកំណត់បន្ថែម</h2>
    <section class="disclosure-list">
      <details class="disclosure feature-manager">
        <summary>
          <span class="disclosure__icon disclosure__icon--purple" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" width="20" height="20"><path d="M4 7h10M18 7h2M4 17h2M10 17h10"/><circle cx="16" cy="7" r="2"/><circle cx="8" cy="17" r="2"/></svg>
          </span>
          <span class="disclosure__copy"><strong>មុខងារប្រើប្រាស់</strong><small>បានបើក {{ enabledFeatureCount() }} ក្នុងចំណោម {{ featureOptions.length }}</small></span>
          <svg class="disclosure__chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="16" height="16" aria-hidden="true"><polyline points="9 18 15 12 9 6"/></svg>
        </summary>
        <div class="disclosure__body feature-list">
          <p class="feature-list__intro">លាក់តែប៊ូតុងដែលអ្នកមិនប្រើ។ ប្រតិបត្តិការ និងទិន្នន័យរបស់អ្នកមិនត្រូវបានលុបទេ។</p>
          <div class="feature-actions" role="group" aria-label="ជម្រើសមុខងាររហ័ស">
            <button class="feature-actions__simple" type="button" (click)="useSimpleFeatures()">របៀបសាមញ្ញ</button>
            <button type="button" (click)="showAllFeatures()">បង្ហាញទាំងអស់</button>
          </div>
          <div class="feature-options">
            @for (option of featureOptions; track option.key) {
              <div class="feature-row">
                <div class="setting-copy">
                  <strong>{{ option.title }}</strong>
                  <span>{{ option.description }}</span>
                </div>
                <button class="toggle feature-toggle" [class.toggle--on]="prefs.featureVisible(option.key)" type="button" (click)="toggleFeature(option.key)" [attr.aria-pressed]="prefs.featureVisible(option.key)" [attr.aria-label]="'បើក ឬបិទ ' + option.title"><span></span></button>
              </div>
            }
          </div>
          <p class="feature-list__note">ការកំណត់នេះអនុវត្តលើឧបករណ៍នេះប៉ុណ្ណោះ។</p>
        </div>
      </details>

      <details class="disclosure">
        <summary>
          <span class="disclosure__icon disclosure__icon--blue" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" width="20" height="20"><path d="M8 2v4M16 2v4M3 10h18"/><rect x="3" y="4" width="18" height="17" rx="3"/><path d="M8 15h8"/></svg>
          </span>
          <span class="disclosure__copy"><strong>ប្រើប្រាស់ប្រចាំថ្ងៃ</strong><small>ប៊ូតុងរហ័ស ដែនកំណត់ និងសង្ខេប Bot</small></span>
          <svg class="disclosure__chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="16" height="16" aria-hidden="true"><polyline points="9 18 15 12 9 6"/></svg>
        </summary>
        <div class="disclosure__body daily">
          <div class="daily__sub">ប៊ូតុងកត់ត្រារហ័ស — បង្ហាញក្នុងទំព័របន្ថែម និង Bot (/quick)</div>
          @if (preferencesLoading()) { <p class="loading-copy" role="status">កំពុងទាញយកការកំណត់…</p> }
          @for (row of presetRows; track $index; let i = $index) {
            <div class="preset-row">
              <input class="pfield pfield--label" [(ngModel)]="row.label" [attr.aria-label]="'ឈ្មោះប៊ូតុងទី ' + (i + 1)" maxlength="30" autocomplete="off" placeholder="ឈ្មោះ ឧ. កាហ្វេ" />
              <input class="pfield pfield--amt" type="number" inputmode="decimal" [(ngModel)]="row.amount" [attr.aria-label]="'ចំនួនទឹកប្រាក់ប៊ូតុងទី ' + (i + 1)" min="0" [step]="row.currency === 'KHR' ? 100 : 0.01" placeholder="4000" />
              <button class="pcur" type="button" (click)="togglePresetCurrency(i)" [attr.aria-label]="'ប្ដូររូបិយប័ណ្ណប៊ូតុងទី ' + (i + 1)">{{ row.currency === 'KHR' ? '៛' : '$' }}</button>
              <button class="pdel" type="button" (click)="removePreset(i)" [attr.aria-label]="'លុបប៊ូតុងទី ' + (i + 1)">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="15" height="15"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
              </button>
            </div>
          }
          @if (presetRows.length < 8) { <button class="padd" type="button" (click)="addPreset()">+ បន្ថែមប៊ូតុង</button> }
          <div class="daily__row hairline-b daily__row--separated">
            <div><div class="daily__k">ដែនកំណត់ចំណាយប្រចាំថ្ងៃ (រៀល)</div><div class="daily__hint">ទុកទទេ = បិទ · Bot នឹងព្រមានពេលចាយលើស</div></div>
            <input class="pfield pfield--limit" type="number" inputmode="numeric" [(ngModel)]="dailyLimit" min="1" step="100" aria-label="ដែនកំណត់ចំណាយប្រចាំថ្ងៃជារៀល" placeholder="—" />
          </div>
          <div class="daily__row">
            <div><div class="daily__k">សង្ខេបប្រចាំថ្ងៃពី Bot</div><div class="daily__hint">សង្ខេបព្រឹក និងរំលឹកល្ងាច</div></div>
            <button class="toggle" [class.toggle--on]="digestOn" type="button" (click)="digestOn = !digestOn" [attr.aria-pressed]="digestOn" aria-label="បើក ឬបិទសេចក្ដីសង្ខេបប្រចាំថ្ងៃពី Bot"><span></span></button>
          </div>
          <button class="daily__save" type="button" (click)="saveDaily()" [disabled]="dailySaving() || !preferencesReady()">{{ dailySaving() ? 'កំពុងរក្សាទុក…' : 'រក្សាទុកការកំណត់ប្រចាំថ្ងៃ' }}</button>
          @if (dailySaved()) { <p class="ok" role="status"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" width="14" height="14"><polyline points="20 6 9 17 4 12"/></svg>បានរក្សាទុក</p> }
          @if (dailyErr()) { <p class="form-error" role="alert">{{ dailyErr() }}</p> }
        </div>
      </details>

      <details class="disclosure">
        <summary>
          <span class="disclosure__icon disclosure__icon--green" aria-hidden="true">$</span>
          <span class="disclosure__copy"><strong>អត្រាប្ដូរប្រាក់</strong><small>1 USD = {{ rate || 4100 }} KHR</small></span>
          <svg class="disclosure__chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="16" height="16" aria-hidden="true"><polyline points="9 18 15 12 9 6"/></svg>
        </summary>
        <div class="disclosure__body rate">
          <div class="rate__row">
            <span class="rate__lead">1 ដុល្លារ</span><span class="rate__eq">=</span>
            <input class="rate__in" type="number" inputmode="numeric" [(ngModel)]="rate" min="1000" max="100000" step="1" aria-label="អត្រាប្ដូរប្រាក់មួយដុល្លារជារៀល" placeholder="4100" />
            <span class="rate__unit">រៀល</span>
          </div>
          <p class="hint">ប្រើសម្រាប់បម្លែង USD និង KHR ក្នុងរបាយការណ៍។</p>
          <button class="rate__save" type="button" (click)="saveRate()" [disabled]="rateSaving()">{{ rateSaving() ? 'កំពុងរក្សាទុក…' : 'រក្សាទុក' }}</button>
          @if (rateSaved()) { <p class="ok rate__msg" role="status"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" width="14" height="14"><polyline points="20 6 9 17 4 12"/></svg>បានរក្សាទុក</p> }
          @if (rateErr()) { <p class="form-error rate__msg" role="alert">{{ rateErr() }}</p> }
        </div>
      </details>

      <details class="disclosure">
        <summary>
          <span class="disclosure__icon disclosure__icon--red" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" width="20" height="20"><path d="M4 7h16v10H4z"/><path d="M7 11h5"/><circle cx="17" cy="14" r="1"/></svg>
          </span>
          <span class="disclosure__copy"><strong>Bakong និង KHQR</strong><small>{{ bakong || 'មិនទាន់ភ្ជាប់គណនី' }}</small></span>
          <svg class="disclosure__chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="16" height="16" aria-hidden="true"><polyline points="9 18 15 12 9 6"/></svg>
        </summary>
        <div class="disclosure__body account-form">
          <div class="field-row">
            <input class="field" [(ngModel)]="bakong" (ngModelChange)="bakongErr.set(null)" aria-label="លេខសម្គាល់គណនី Bakong" maxlength="100" autocomplete="off" autocapitalize="none" spellcheck="false" placeholder="name@bank" />
            <button class="save" type="button" (click)="saveBakong()" [disabled]="bakongSaving()">{{ bakongSaving() ? 'កំពុងរក្សាទុក…' : 'រក្សាទុក' }}</button>
          </div>
          <p class="hint">ប្រើសម្រាប់បង្កើត KHQR ទារប្រាក់។ ឧ. name&#64;bank</p>
          @if (saved()) { <p class="ok" role="status"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" width="14" height="14"><polyline points="20 6 9 17 4 12"/></svg>បានរក្សាទុក</p> }
          @if (bakongErr()) { <p class="form-error" role="alert">{{ bakongErr() }}</p> }
        </div>
      </details>
    </section>

    <h2 class="lbl">ទិន្នន័យ និងគណនី</h2>
    <section class="card data-card">
      <button class="nav-row hairline-b" type="button" (click)="exportCsv()" [disabled]="exporting()">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" width="20" height="20">
          <path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4" />
          <polyline points="7 10 12 15 17 10" />
          <line x1="12" y1="15" x2="12" y2="3" />
        </svg>
        <span class="nav-row__l">{{ exporting() ? 'កំពុងរៀបចំឯកសារ…' : 'ទាញយកប្រតិបត្តិការខែនេះ (CSV)' }}</span>
        <svg class="nav-row__chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="16" height="16">
          <polyline points="9 18 15 12 9 6" />
        </svg>
      </button>
      <button class="logout" type="button" (click)="logout()">ចាកចេញពីគណនីនេះ</button>
    </section>

    @if (showPinSetup()) {
      <app-pin-lock mode="set" (done)="showPinSetup.set(false)" (cancel)="showPinSetup.set(false)" />
    }
  `,
  styles: [
    `
      :host {
        display: block;
        padding: var(--space-4);
        padding-bottom: calc(88px + var(--safe-bottom));
        max-width: 600px;
        margin: 0 auto;
        width: 100%;
      }
      .settings-head {
        margin: 2px 2px var(--space-4);
      }
      .settings-head span {
        display: block;
        color: var(--text-muted);
        font-size: 12px;
      }
      .settings-head h1 {
        margin-top: 2px;
        font-size: 28px;
        letter-spacing: -0.4px;
      }
      .notice {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: var(--space-3);
        padding: 12px var(--space-3);
        margin-bottom: var(--space-4);
        border-radius: var(--radius-md);
        font-size: 12.5px;
        line-height: 1.7;
      }
      .notice--error {
        color: var(--danger);
        background: color-mix(in srgb, var(--danger) 9%, var(--surface));
        border: 0.5px solid color-mix(in srgb, var(--danger) 28%, transparent);
      }
      .notice button {
        flex: 0 0 auto;
        min-height: 40px;
        padding: 0 12px;
        border: 0;
        border-radius: var(--radius-sm);
        background: var(--surface);
        color: var(--danger);
        font-family: var(--font-app);
        font-weight: 600;
        cursor: pointer;
      }
      .profile-card {
        display: flex;
        align-items: center;
        gap: var(--space-3);
        padding: var(--space-4);
        margin-bottom: var(--space-5);
        border: 0.5px solid var(--hairline);
        border-radius: var(--radius-lg);
        background: var(--surface);
      }
      .profile-card__avatar {
        width: 52px;
        height: 52px;
        flex: 0 0 52px;
        display: flex;
        align-items: center;
        justify-content: center;
        border-radius: 17px;
        background: var(--accent-soft);
        color: var(--accent);
        font-size: 22px;
        font-weight: 600;
      }
      .profile-card__main {
        flex: 1;
        min-width: 0;
        display: flex;
        flex-direction: column;
      }
      .profile-card__main strong {
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
        font-size: 15px;
      }
      .profile-card__main span {
        color: var(--text-muted);
        font-size: 12px;
      }
      .profile-card__level {
        display: flex;
        flex-direction: column;
        align-items: flex-end;
        padding: 7px 10px;
        border-radius: 12px;
        background: var(--accent-soft);
        color: var(--accent);
      }
      .profile-card__level strong {
        font-size: 12px;
      }
      .profile-card__level span {
        font-size: 10px;
      }
      .card {
        background: var(--surface);
        border: 0.5px solid var(--hairline);
        border-radius: var(--radius-lg);
        padding: 0 var(--space-4);
        margin-bottom: var(--space-5);
        overflow: hidden;
      }
      .card__row {
        display: flex;
        justify-content: space-between;
        padding: var(--space-3) 0;
      }
      .card__row:last-child {
        border-bottom: none;
      }
      .k {
        color: var(--text-muted);
      }
      .v {
        font-weight: 500;
      }
      .nav-row {
        display: flex;
        align-items: center;
        gap: var(--space-3);
        width: 100%;
        min-height: 56px;
        padding: 10px 0;
        background: none;
        border: none;
        cursor: pointer;
        font-family: var(--font-app);
        color: var(--text);
      }
      .nav-row__l {
        flex: 1;
        text-align: left;
        font-size: 14.5px;
        font-weight: 500;
      }
      .nav-row__chev {
        color: var(--text-muted);
        opacity: 0.5;
      }
      .nav-row svg:first-child {
        color: var(--accent);
      }
      .lbl {
        font-size: 12px;
        color: var(--text-muted);
        font-weight: 600;
        letter-spacing: 0.2px;
        margin: 0 2px var(--space-2);
      }
      .setting-row {
        min-height: 68px;
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: var(--space-3);
        padding: 10px 0;
      }
      .setting-copy {
        flex: 1;
        min-width: 0;
        display: flex;
        flex-direction: column;
      }
      .setting-copy strong {
        font-size: 14px;
        font-weight: 500;
      }
      .setting-copy span {
        color: var(--text-muted);
        font-size: 11.5px;
        line-height: 1.5;
      }
      .theme-setting {
        align-items: center;
      }
      .toggle {
        width: 51px;
        height: 31px;
        flex: 0 0 51px;
        padding: 2px;
        border: 0;
        border-radius: 999px;
        background: var(--text-tertiary);
        cursor: pointer;
        transition: background 0.18s ease;
      }
      .toggle span {
        display: block;
        width: 27px;
        height: 27px;
        border-radius: 50%;
        background: #fff;
        box-shadow: 0 1px 3px rgba(0, 0, 0, 0.2);
        transition: transform 0.18s ease;
      }
      .toggle--on {
        background: var(--accent);
      }
      .toggle--on span {
        transform: translateX(20px);
      }
      .toggle:disabled {
        opacity: 0.45;
        cursor: wait;
      }
      button:focus-visible,
      input:focus-visible {
        outline: 2px solid var(--accent);
        outline-offset: 2px;
      }
      .field-row {
        display: flex;
        gap: var(--space-2);
      }
      .field {
        flex: 1;
        background: var(--surface);
        border: 0.5px solid var(--hairline);
        border-radius: var(--radius-md);
        padding: 12px;
        font-family: var(--font-app);
        color: var(--text);
      }
      .save {
        min-height: 46px;
        padding: 0 var(--space-4);
        border: none;
        border-radius: var(--radius-md);
        background: var(--accent);
        color: var(--accent-text);
        font-weight: 500;
        cursor: pointer;
      }
      .save:disabled,
      .nav-row:disabled {
        opacity: 0.55;
        cursor: wait;
      }
      .hint {
        color: var(--text-muted);
        font-size: 12px;
        margin-top: var(--space-2);
      }
      .loading-copy {
        min-height: 44px;
        display: flex;
        align-items: center;
        color: var(--text-muted);
        font-size: 12.5px;
      }

      .disclosure-list {
        margin-bottom: var(--space-5);
        overflow: hidden;
        border: 0.5px solid var(--hairline);
        border-radius: var(--radius-lg);
        background: var(--surface);
      }
      .disclosure {
        border-bottom: 0.5px solid var(--hairline);
      }
      .disclosure:last-child {
        border-bottom: 0;
      }
      .disclosure summary {
        min-height: 66px;
        display: flex;
        align-items: center;
        gap: var(--space-3);
        padding: 10px var(--space-4);
        list-style: none;
        cursor: pointer;
      }
      .disclosure summary::-webkit-details-marker {
        display: none;
      }
      .disclosure[open] summary {
        border-bottom: 0.5px solid var(--hairline);
      }
      .disclosure__icon {
        width: 34px;
        height: 34px;
        flex: 0 0 34px;
        display: flex;
        align-items: center;
        justify-content: center;
        border-radius: 9px;
        color: #fff;
        font-size: 18px;
        font-weight: 600;
      }
      .disclosure__icon--blue { background: #007aff; }
      .disclosure__icon--green { background: #34c759; }
      .disclosure__icon--red { background: #ff3b30; }
      .disclosure__icon--purple { background: #5856d6; }
      .disclosure__copy {
        flex: 1;
        min-width: 0;
        display: flex;
        flex-direction: column;
      }
      .disclosure__copy strong {
        font-size: 14px;
        font-weight: 500;
      }
      .disclosure__copy small {
        overflow: hidden;
        color: var(--text-muted);
        font-size: 11.5px;
        line-height: 1.5;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .disclosure__chev {
        flex: 0 0 auto;
        color: var(--text-tertiary);
        transition: transform 0.18s ease;
      }
      .disclosure[open] .disclosure__chev {
        transform: rotate(90deg);
      }
      .disclosure__body {
        padding: var(--space-4);
        background: color-mix(in srgb, var(--surface-2) 45%, var(--surface));
      }

      .feature-list__intro,
      .feature-list__note {
        color: var(--text-muted);
        font-size: 12px;
        line-height: 1.7;
      }
      .feature-list__intro { margin-bottom: var(--space-3); }
      .feature-list__note { margin-top: var(--space-3); }
      .feature-actions {
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: var(--space-2);
        margin-bottom: var(--space-3);
      }
      .feature-actions button {
        min-height: 42px;
        border: 0;
        border-radius: 12px;
        background: var(--surface);
        color: var(--accent);
        font: 600 12px var(--font-app);
        cursor: pointer;
      }
      .feature-actions__simple {
        background: var(--accent-soft) !important;
      }
      .feature-options {
        overflow: hidden;
        border: 0.5px solid var(--hairline);
        border-radius: var(--radius-md);
        background: var(--surface);
      }
      .feature-row {
        min-height: 64px;
        display: flex;
        align-items: center;
        gap: var(--space-3);
        padding: 9px var(--space-3);
        border-bottom: 0.5px solid var(--hairline);
      }
      .feature-row:last-child { border-bottom: 0; }
      .feature-toggle { flex-shrink: 0; }

      /* Daily-use editor inside a collapsed disclosure row. */
      .daily {
        border: 0;
        border-radius: 0;
        margin: 0;
      }
      .daily__sub {
        font-size: 12.5px;
        color: var(--text-muted);
        margin-bottom: var(--space-3);
        line-height: 1.7;
      }
      .preset-row {
        display: flex;
        gap: var(--space-2);
        margin-bottom: var(--space-2);
        align-items: center;
      }
      .pfield {
        background: var(--bg);
        border: 0.5px solid var(--hairline);
        border-radius: var(--radius-md);
        padding: 10px var(--space-3);
        min-height: 44px;
        font-size: 16px;
        font-family: var(--font-app);
        color: var(--text);
        outline: none;
        min-width: 0;
      }
      .pfield:focus {
        border-color: var(--accent);
      }
      .pfield--label {
        flex: 1.4;
      }
      .pfield--amt {
        flex: 1;
        text-align: right;
        font-variant-numeric: tabular-nums;
      }
      .pfield--limit {
        width: 120px;
        text-align: right;
        font-variant-numeric: tabular-nums;
        flex-shrink: 0;
      }
      .pcur {
        flex: 0 0 auto;
        width: 40px;
        min-height: 44px;
        border: 0.5px solid var(--hairline);
        border-radius: var(--radius-md);
        background: transparent;
        color: var(--accent);
        font-size: 15px;
        font-weight: 600;
        cursor: pointer;
        font-family: var(--font-app);
      }
      .pdel {
        flex: 0 0 auto;
        width: 44px;
        min-height: 44px;
        border: none;
        background: transparent;
        color: var(--text-muted);
        cursor: pointer;
        display: flex;
        align-items: center;
        justify-content: center;
      }
      .padd {
        width: 100%;
        padding: 10px;
        margin-top: var(--space-1);
        border: 0.5px dashed var(--hairline);
        border-radius: var(--radius-md);
        background: transparent;
        color: var(--accent);
        font-size: 13px;
        font-weight: 500;
        cursor: pointer;
        font-family: var(--font-app);
      }
      .daily__row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: var(--space-3);
        padding: var(--space-3) 0;
      }
      .daily__row--separated {
        margin-top: var(--space-3);
        padding-top: var(--space-3);
        border-top: 0.5px solid var(--hairline);
      }
      .daily__k {
        font-size: 14px;
        font-weight: 500;
        color: var(--text);
      }
      .daily__hint {
        font-size: 12px;
        color: var(--text-muted);
        margin-top: 2px;
        line-height: 1.7;
      }
      .daily__save {
        width: 100%;
        margin-top: var(--space-2);
        background: var(--accent);
        color: var(--accent-text);
        border: none;
        border-radius: var(--radius-md);
        padding: 13px;
        min-height: 46px;
        font-weight: 600;
        font-size: 14px;
        cursor: pointer;
        font-family: var(--font-app);
        transition: opacity 0.15s ease;
      }
      .daily__save:disabled {
        opacity: 0.5;
        cursor: not-allowed;
      }

      /* Exchange-rate editor inside a collapsed disclosure row. */
      .rate {
        border: 0;
        border-radius: 0;
        margin: 0;
      }
      .rate__row {
        display: flex;
        align-items: center;
        gap: var(--space-2);
      }
      .rate__lead,
      .rate__unit {
        font-size: 15px;
        font-weight: 600;
        color: var(--text);
        white-space: nowrap;
        flex: 0 0 auto;
      }
      .rate__eq {
        font-size: 18px;
        color: var(--text-muted);
        font-weight: 500;
        flex: 0 0 auto;
      }
      .rate__in {
        flex: 1;
        min-width: 0;
        background: var(--bg);
        border: 0.5px solid var(--hairline);
        border-radius: var(--radius-md);
        padding: 12px;
        font-size: 20px;
        font-weight: 600;
        text-align: center;
        font-variant-numeric: tabular-nums;
        color: var(--text);
        outline: none;
        font-family: var(--font-app);
      }
      .rate__in:focus {
        border-color: var(--accent);
      }
      .rate__save {
        width: 100%;
        margin-top: var(--space-3);
        background: var(--accent);
        color: var(--accent-text);
        border: none;
        border-radius: var(--radius-md);
        padding: 13px;
        min-height: 46px;
        font-weight: 600;
        font-size: 14px;
        cursor: pointer;
        font-family: var(--font-app);
        transition: opacity 0.15s ease;
      }
      .rate__save:disabled {
        opacity: 0.5;
        cursor: not-allowed;
      }
      .rate__msg {
        margin-top: var(--space-3);
        margin-bottom: 0;
      }
      .form-error {
        color: var(--danger);
        font-size: 12.5px;
        line-height: 1.7;
        margin-top: var(--space-2);
      }
      .ok {
        color: var(--success);
        display: flex;
        align-items: center;
        gap: 5px;
        font-size: 13px;
      }
      .theme-options {
        display: flex;
        flex: 0 0 auto;
        gap: 7px;
      }
      .theme-btn {
        width: 32px;
        height: 32px;
        border-radius: 50%;
        border: 5px solid var(--surface);
        cursor: pointer;
        opacity: 0.55;
        box-shadow: 0 0 0 1px var(--hairline);
        transition:
          opacity 0.18s,
          box-shadow 0.18s;
      }
      .theme-btn--on {
        opacity: 1;
        box-shadow: 0 0 0 2px var(--text);
      }
      .account-form {
        margin: 0;
        border: 0;
        border-radius: 0;
      }
      .account-form .hint {
        margin-bottom: 0;
      }
      .data-card {
        margin-bottom: 0;
      }
      .logout {
        width: 100%;
        min-height: 56px;
        background: transparent;
        color: var(--danger);
        border: 0;
        padding: 10px 0;
        text-align: left;
        font-weight: 500;
        cursor: pointer;
        font-family: var(--font-app);
      }
      @media (max-width: 420px) {
        .profile-card__level {
          display: none;
        }
        .field-row {
          flex-direction: column;
        }
        .field-row .save {
          width: 100%;
        }
        .preset-row {
          display: grid;
          grid-template-columns: minmax(0, 1.4fr) minmax(0, 1fr) 40px 44px;
        }
        .daily__row {
          align-items: flex-start;
          flex-direction: column;
        }
        .pfield--limit {
          width: 100%;
        }
        .theme-options { gap: 5px; }
        .theme-btn { width: 30px; height: 30px; }
      }
    `,
  ],
})
export class SettingsComponent implements OnInit {
  private api = inject(ApiService);
  protected auth = inject(AuthService);
  protected prefs = inject(PrefsService);
  private tg = inject(TelegramService);
  private router = inject(Router);
  protected readonly featureOptions = FEATURE_OPTIONS;

  protected bakong = '';
  protected rate = 4100;
  protected profileLoading = signal(true);
  protected preferencesLoading = signal(true);
  protected preferencesReady = signal(false);
  protected profileLoadError = signal<string | null>(null);
  protected preferencesLoadError = signal<string | null>(null);
  protected dailySaving = signal(false);
  protected rateSaving = signal(false);
  protected bakongSaving = signal(false);
  protected coachSaving = signal(false);
  protected exporting = signal(false);
  protected saved = signal(false);
  protected bakongErr = signal<string | null>(null);
  protected coachErr = signal<string | null>(null);
  protected rateSaved = signal(false);
  protected rateErr = signal<string | null>(null);
  protected showPinSetup = signal(false);

  // Daily-use settings (presets / limit / digest)
  protected presetRows: PresetRow[] = [];
  protected dailyLimit: number | null = null;
  protected digestOn = true;
  protected dailySaved = signal(false);
  protected dailyErr = signal<string | null>(null);

  protected profileInitial(): string {
    return (this.auth.user()?.displayName || 'L').trim().charAt(0).toUpperCase();
  }

  ngOnInit(): void {
    this.reloadSettings();
  }

  reloadSettings(): void {
    this.loadProfile();
    this.loadPreferences();
  }

  private loadProfile(): void {
    this.profileLoading.set(true);
    this.profileLoadError.set(null);
    this.api.me().subscribe({
      next: (u) => {
        this.auth.setUser(u);
        this.bakong = u.bakongAccountId || '';
        this.rate = u.usdToKhrRate || 4100;
        this.profileLoading.set(false);
      },
      error: () => {
        this.profileLoading.set(false);
        this.profileLoadError.set('មិនអាចទាញយកព័ត៌មានគណនីបានទេ។');
      },
    });
  }

  private loadPreferences(): void {
    this.preferencesLoading.set(true);
    this.preferencesReady.set(false);
    this.preferencesLoadError.set(null);
    this.api.getPreferences().subscribe({
      next: (p) => {
        this.applyPreferences(p.presets);
        this.dailyLimit = p.dailyLimitMinor;
        this.digestOn = p.enableDailyDigest;
        this.preferencesLoading.set(false);
        this.preferencesReady.set(true);
      },
      error: () => {
        this.preferencesLoading.set(false);
        this.preferencesLoadError.set('មិនអាចទាញយកការកំណត់ប្រចាំថ្ងៃបានទេ។');
      },
    });
  }

  private applyPreferences(presets: Preset[]): void {
    this.presetRows = presets.map((x) => ({
      label: x.label,
      amount: x.currency === 'USD' ? x.amountMinor / 100 : x.amountMinor,
      currency: x.currency,
    }));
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

    if (!this.preferencesReady()) {
      this.dailyErr.set('សូមទាញយកការកំណត់ឡើងវិញ មុនពេលរក្សាទុក។');
      return;
    }

    const hasInvalidPreset = this.presetRows.some((row) => {
      const hasLabel = row.label.trim().length > 0;
      const amount = Number(row.amount);
      const hasAmount = row.amount != null && Number.isFinite(amount) && amount > 0;
      return hasLabel !== hasAmount;
    });
    if (hasInvalidPreset) {
      this.dailyErr.set('ប៊ូតុងនីមួយៗត្រូវមានទាំងឈ្មោះ និងចំនួនទឹកប្រាក់។');
      return;
    }

    const presets: Preset[] = this.presetRows
      .filter((r) => r.label.trim() && r.amount != null && Number(r.amount) > 0)
      .map((r) => ({
        label: r.label.trim(),
        amountMinor: toMinor(r.amount!, r.currency),
        currency: r.currency,
      }));

    const limit = Number(this.dailyLimit);
    if (this.dailyLimit != null && (!Number.isFinite(limit) || limit < 0 || !Number.isSafeInteger(Math.round(limit)))) {
      this.dailyErr.set('ដែនកំណត់ប្រចាំថ្ងៃត្រូវជាចំនួនរៀលត្រឹមត្រូវ។');
      return;
    }

    this.dailySaving.set(true);
    this.api
      .updatePreferences({
        presets,
        enableDailyDigest: this.digestOn,
        ...(limit > 0 ? { dailyLimitMinor: Math.round(limit) } : { clearDailyLimit: true }),
      })
      .subscribe({
        next: (p) => {
          this.dailySaving.set(false);
          this.dailySaved.set(true);
          this.applyPreferences(p.presets);
          this.dailyLimit = p.dailyLimitMinor;
          this.digestOn = p.enableDailyDigest;
          this.tg.haptic();
        },
        error: (e) => {
          this.dailySaving.set(false);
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
    this.rateSaving.set(true);
    this.api.setExchangeRate(r).subscribe({
      next: (u) => {
        this.auth.setUser(u);
        this.rate = u.usdToKhrRate;
        this.rateSaving.set(false);
        this.rateSaved.set(true);
        this.tg.haptic();
      },
      error: (e) => {
        this.rateSaving.set(false);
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
    const accountId = this.bakong.trim();
    this.bakongErr.set(null);
    if (!/^[^\s@]+@[^\s@]+$/.test(accountId) || accountId.length > 100) {
      this.bakongErr.set('សូមបញ្ចូលគណនី Bakong ត្រឹមត្រូវ ដូចជា name@bank។');
      return;
    }
    this.bakongSaving.set(true);
    this.saved.set(false);
    this.api.setBakongAccount(accountId).subscribe({
      next: (u) => {
        this.auth.setUser(u);
        this.bakong = u.bakongAccountId || accountId;
        this.bakongSaving.set(false);
        this.saved.set(true);
        this.tg.haptic();
      },
      error: (e) => {
        this.bakongSaving.set(false);
        this.bakongErr.set(e?.error?.error || 'រក្សាទុកគណនី Bakong មិនបាន។');
      },
    });
  }

  toggleRoastMode(): void {
    this.coachSaving.set(true);
    this.coachErr.set(null);
    this.api.toggleRoastMode().subscribe({
      next: (u) => {
        this.auth.setUser(u);
        this.coachSaving.set(false);
        this.tg.haptic();
      },
      error: () => {
        this.coachSaving.set(false);
        this.coachErr.set('មិនអាចប្ដូរការកំណត់ AI បានទេ។');
      },
    });
  }

  toggleLocation(): void {
    this.prefs.setLocationEnabled(!this.prefs.locationEnabled());
    this.tg.haptic();
  }

  protected enabledFeatureCount(): number {
    return this.featureOptions.filter((option) => this.prefs.featureVisible(option.key)).length;
  }

  protected toggleFeature(feature: OptionalFeatureKey): void {
    this.prefs.setFeatureVisible(feature, !this.prefs.featureVisible(feature));
    this.tg.haptic();
  }

  protected useSimpleFeatures(): void {
    this.prefs.useSimpleFeatures();
    this.tg.haptic();
  }

  protected showAllFeatures(): void {
    this.prefs.showAllFeatures();
    this.tg.haptic();
  }

  setTheme(color: string): void {
    this.prefs.setTheme(color);
    this.tg.haptic();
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
    this.exporting.set(true);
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
        this.exporting.set(false);
      },
      error: () => {
        this.exporting.set(false);
        this.tg.alert('នាំចេញមិនបាន');
      },
    });
  }

  logout(): void {
    this.auth.logout();
    this.router.navigateByUrl('/login');
  }
}
