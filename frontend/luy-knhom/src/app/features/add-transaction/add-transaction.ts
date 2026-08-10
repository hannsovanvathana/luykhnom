import { Component, OnDestroy, OnInit, computed, inject, signal, HostListener, ChangeDetectionStrategy } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { forkJoin } from 'rxjs';
import { FormsModule } from '@angular/forms';
import { DomSanitizer, SafeHtml, SafeUrl } from '@angular/platform-browser';
import { ApiService } from '../../core/api.service';
import { AuthService } from '../../core/auth.service';
import { PrefsService } from '../../core/prefs.service';
import { TelegramService } from '../../core/telegram.service';
import { CategoryDto, Currency, Preset, TxType, WalletDto } from '../../core/models';
import { toMinor, formatMinor } from '../../core/money';
import { categoryIconSvg } from '../../core/category-icon';
import { financeMonthKey } from '../../core/finance-date';
import {
  expenseCurrencies,
  OriginalWalletMovement,
  spendableBalanceMinor,
  SUPPORTED_CURRENCIES,
  walletBalanceMinor,
} from '../../core/wallet-spending';
import {
  clearTransactionDraft,
  loadTransactionDraft,
  saveTransactionDraft,
  TransactionDraft,
} from '../../core/transaction-draft';

@Component({
  selector: 'app-add-transaction',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule],
  template: `
    <header class="ah">
      <button class="ah__back" (click)="back()" aria-label="ត្រឡប់">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" width="20" height="20"><polyline points="15 18 9 12 15 6"/></svg>
      </button>
      <h1 class="ah__title">{{ isOpeningBalance() ? 'កែសមតុល្យដើម' : (editId() ? 'កែប្រតិបត្តិការ' : 'បន្ថែមប្រតិបត្តិការ') }}</h1>
      @if (editId() && canDelete()) {
        <button class="ah__del" (click)="remove()" [disabled]="busy()" aria-label="delete">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" width="20" height="20"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 01-2 2H8a2 2 0 01-2-2L5 6m3 0V4a2 2 0 012-2h4a2 2 0 012 2v2"/></svg>
        </button>
      } @else { <span style="width:36px"></span> }
    </header>

    @if (!editId() && presetsList().length > 0) {
      <div class="presets">
        @for (p of presetsList(); track $index) {
          <button class="preset-chip" type="button" (click)="applyPreset(p)">
            {{ p.label }} · {{ fmtPreset(p) }}
          </button>
        }
      </div>
    }

    @if (!editId() && draftRestored()) {
      <div class="draft-banner" role="status">
        <span class="draft-banner__icon">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" width="20" height="20"><path d="M5 4h11l3 3v13H5z"/><path d="M8 4v6h8V4"/><path d="M8 20v-6h8v6"/></svg>
        </span>
        <span class="draft-banner__copy">
          <strong>បានស្ដារព័ត៌មានដែលមិនទាន់រក្សាទុក</strong>
          <small>ការកែថ្មីនឹងរក្សាទុកដោយស្វ័យប្រវត្តិលើឧបករណ៍នេះ។</small>
        </span>
        <button type="button" (click)="discardDraft()">សម្អាត</button>
      </div>
    }

    @if (isOpeningBalance()) {
      <div class="source-note">
        <strong>សមតុល្យដើមរបស់កាបូប</strong>
        <span>អ្នកអាចកែចំនួន រូបិយប័ណ្ណ និងកាលបរិច្ឆេទ ឬលុបវាចេញ។ វាមិនរាប់ជាចំណូលទេ។</span>
      </div>
    } @else {
      <div class="seg">
        <button class="seg__b" [class.seg__b--expense]="type() === 'Expense'" (click)="setType('Expense')">ចំណាយ</button>
        <button class="seg__b" [class.seg__b--income]="type() === 'Income'" (click)="setType('Income')">ចំណូល</button>
      </div>

      <section class="source-card" aria-label="ជ្រើសកាបូប និងរូបិយប័ណ្ណ">
        <div class="source-card__head">
          <div>
            <h2>កាបូប និងរូបិយប័ណ្ណ</h2>
            <p>{{ type() === 'Expense' ? 'ជ្រើសកាបូបមុន ដើម្បីប្រើតែលុយដែលមានពិត' : 'ជ្រើសកាបូបដែលនឹងទទួលចំណូល' }}</p>
          </div>
          <span class="step-badge">១</span>
        </div>

        @if (wallets().length > 0) {
          <div class="wallet-picker" role="radiogroup" aria-label="ជ្រើសកាបូប">
            @for (wallet of wallets(); track wallet.id) {
              <button class="wallet-option" type="button" role="radio"
                [class.wallet-option--on]="walletId() === wallet.id"
                [attr.aria-checked]="walletId() === wallet.id"
                (click)="selectWallet(wallet.id)">
                <span class="wallet-option__icon">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" width="21" height="21"><path d="M21 12V7H5a2 2 0 010-4h14v4"/><path d="M3 5v14a2 2 0 002 2h16v-5"/><path d="M18 12a2 2 0 000 4h4v-4z"/></svg>
                </span>
                <span class="wallet-option__copy">
                  <strong>{{ wallet.name }}</strong>
                  <small>{{ walletBalanceSummary(wallet) }}</small>
                </span>
                <span class="wallet-option__check" aria-hidden="true">
                  <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" width="13" height="13"><polyline points="4 10 8 14 16 6"/></svg>
                </span>
              </button>
            }
            <button class="wallet-option wallet-option--outside" type="button" role="radio"
              [class.wallet-option--on]="walletId() === null"
              [attr.aria-checked]="walletId() === null"
              (click)="selectWallet(null)">
              <span class="wallet-option__icon">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" width="21" height="21"><path d="M4 7h16v12H4z"/><path d="M7 7V5h5l2 2"/><path d="M12 11v3"/><path d="M12 17h.01"/></svg>
              </span>
              <span class="wallet-option__copy">
                <strong>ក្រៅកាបូប</strong>
                <small>មិនគណនាសមតុល្យកាបូប</small>
              </span>
              <span class="wallet-option__check" aria-hidden="true">
                <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" width="13" height="13"><polyline points="4 10 8 14 16 6"/></svg>
              </span>
            </button>
          </div>
        } @else {
          <button class="no-wallet" type="button" (click)="createWallet()">
            <span>មិនទាន់មានកាបូប</span>
            <strong>បង្កើតកាបូបថ្មី</strong>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" width="16" height="16"><polyline points="9 18 15 12 9 6"/></svg>
          </button>
        }

        <div class="source-card__divider"></div>
        <div class="currency-head">
          <span>រូបិយប័ណ្ណ</span>
          @if (selectedWallet() && type() === 'Expense') {
            <small>បង្ហាញតែរូបិយប័ណ្ណដែលមានលុយ</small>
          }
        </div>
        <div class="currency-options" role="radiogroup" aria-label="ជ្រើសរូបិយប័ណ្ណ">
          @for (cur of availableCurrencies(); track cur) {
            <button class="currency-choice" type="button" role="radio"
              [class.currency-choice--on]="currency() === cur"
              [attr.aria-checked]="currency() === cur"
              (click)="selectCurrency(cur)">
              <span class="currency-choice__symbol">{{ cur === 'KHR' ? '៛' : '$' }}</span>
              <span class="currency-choice__copy">
                <strong>{{ cur }}</strong>
                @if (selectedWallet()) {
                  <small>{{ type() === 'Expense' ? 'អាចចំណាយ ' + fmtSpendable(cur) : 'សមតុល្យ ' + fmtWalletBalance(cur) }}</small>
                } @else {
                  <small>{{ cur === 'KHR' ? 'ប្រាក់រៀល' : 'ដុល្លារ' }}</small>
                }
              </span>
              <span class="currency-choice__dot"></span>
            </button>
          } @empty {
            <div class="no-funds" role="status">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" width="22" height="22"><circle cx="12" cy="12" r="9"/><path d="M12 8v5"/><path d="M12 17h.01"/></svg>
              <span><strong>កាបូបនេះមិនមានលុយសម្រាប់ចំណាយទេ</strong><small>ជ្រើសកាបូបផ្សេង ឬកត់ត្រាចំណូលចូលកាបូបនេះជាមុន។</small></span>
            </div>
          }
        </div>

        @if (type() === 'Expense' && selectedWallet() && availableCurrencies().includes(currency()) && amount > 0 && !insufficientBalance()) {
          <div class="balance-feedback balance-feedback--ok">
            <span>នៅសល់បន្ទាប់ពីចំណាយ</span>
            <strong class="money">{{ fmtRemaining() }}</strong>
          </div>
        }
        @if (insufficientBalance()) {
          <div class="balance-feedback balance-feedback--error" role="alert">
            <span>ចំនួននេះលើសសមតុល្យដែលអាចចំណាយបាន</span>
            <strong class="money">មាន {{ fmtSpendable(currency()) }}</strong>
          </div>
        }
      </section>
    }

    <div class="amount-card">
      <div class="amount-card__top">
        <span>ចំនួនទឹកប្រាក់</span>
        @if (isOpeningBalance()) {
          <div class="opening-currencies" role="radiogroup" aria-label="ជ្រើសរូបិយប័ណ្ណ">
            @for (cur of supportedCurrencies; track cur) {
              <button type="button" [class.opening-currencies__button--on]="currency() === cur" (click)="selectCurrency(cur)">{{ cur }}</button>
            }
          </div>
        } @else {
          <strong>{{ currency() }}</strong>
        }
      </div>
      <div class="amount__disp" [class.amount__disp--empty]="amountStr() === '0'">
        <span class="amount__symbol">{{ currency() === 'KHR' ? '៛' : '$' }}</span>
        <span class="money">{{ amountStr() }}</span>
      </div>
      @if (preview()) {
        <div class="amount__preview">= {{ preview() }}</div>
      }
    </div>

    <div class="numpad numpad--ops">
      @for (op of ['000','+','−','×']; track op) {
        <button class="numpad__btn numpad__btn--op" (click)="numpadTap(op)">{{ op }}</button>
      }
    </div>

    <div class="numpad">
      @for (btn of ['1','2','3','4','5','6','7','8','9','.','0','back']; track btn) {
        <button class="numpad__btn" (click)="numpadTap(btn)" [attr.aria-label]="btn === 'back' ? 'លុបលេខ' : btn">
          @if (btn === 'back') {
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" width="22" height="22"><path d="M21 4H8l-7 8 7 8h13a2 2 0 002-2V6a2 2 0 00-2-2z"/><line x1="18" y1="9" x2="12" y2="15"/><line x1="12" y1="9" x2="18" y2="15"/></svg>
          } @else {
            {{ btn }}
          }
        </button>
      }
    </div>

    @if (!isOpeningBalance()) {
      <h2 class="lbl">ប្រភេទ</h2>
      <div class="cats">
        @for (c of categories(); track c.id) {
          <button class="cat" [class.cat--on]="categoryId() === c.id" (click)="selectCategory(c.id)">
            <span class="cat__ic" [innerHTML]="getIcon(c)"></span>
            <span class="cat__n">{{ c.nameKh }}</span>
          </button>
        }
      </div>
    }

    <section class="details-card" [class.details-card--open]="detailsOpen()">
      <button class="details-card__toggle" type="button" (click)="toggleDetails()" [attr.aria-expanded]="detailsOpen()">
        <span class="details-card__icon">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" width="20" height="20"><path d="M5 4h14v16H5z"/><path d="M8 9h8M8 13h8M8 17h5"/></svg>
        </span>
        <span class="details-card__copy">
          <strong>ព័ត៌មានបន្ថែម</strong>
          <small>{{ detailsSummary() }}</small>
        </span>
        <svg class="details-card__chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" width="16" height="16"><polyline points="9 18 15 12 9 6"/></svg>
      </button>

      @if (detailsOpen()) {
        <div class="details-card__body">
          @if (!isOpeningBalance()) {
            <label class="detail-field">
              <span>កំណត់ចំណាំ</span>
              <input class="field" [ngModel]="note" (ngModelChange)="updateNote($event)" (blur)="suggestFromNote()" placeholder="ចំណាំ (មិនបង្ខំ)" />
            </label>
          }
          <label class="detail-field">
            <span>កាលបរិច្ឆេទ</span>
            <input class="field" type="date" [ngModel]="date" (ngModelChange)="updateDate($event)" />
          </label>
          @if (receiptUrl()) {
            <div class="detail-field">
              <span>វិក្កយបត្រ</span>
              <img class="receipt-img" [src]="receiptUrl()" alt="រូបវិក្កយបត្រ" />
            </div>
          }
        </div>
      }
    </section>

    @if (err()) { <p class="err">{{ err() }}</p> }
    @else if (!isOpeningBalance() && type() === 'Expense' && availableCurrencies().length === 0) {
      <p class="save-hint">ជ្រើសកាបូបដែលមានសមតុល្យសម្រាប់ចំណាយ</p>
    } @else if (!isOpeningBalance() && amount > 0 && categoryId() === null) {
      <p class="save-hint">ជ្រើសរើសប្រភេទ​មុន​នឹង​រក្សាទុក</p>
    }

    <button class="save" [class.save--expense]="type() === 'Expense'" [class.save--income]="type() === 'Income'"
      [disabled]="!canSave() || busy()" (click)="save()">
      {{ busy() ? 'កំពុងរក្សាទុក…' : (editId() ? 'រក្សាទុកការកែ' : 'រក្សាទុក') }}
    </button>
  `,
  styles: [`
    :host { display:block; padding:var(--space-4) var(--space-4) calc(var(--space-6) + var(--safe-bottom)); max-width:600px; margin:0 auto; width:100%; }

    .source-note { display:flex; flex-direction:column; gap:3px; margin-bottom:var(--space-3); padding:12px 14px; border:0.5px solid rgba(0,122,255,.2); border-radius:var(--radius-md); background:rgba(0,122,255,.08); }
    .source-note strong { color:var(--text); font-size:14px; }
    .source-note span { color:var(--text-muted); font-size:12px; line-height:1.6; }

    /* Header */
    .ah { display:flex; align-items:center; justify-content:space-between; margin-bottom:var(--space-4); }
    .ah__title { font-size:17px; font-weight:600; }
    .ah__back, .ah__del {
      display:flex; align-items:center; justify-content:center;
      width:40px; height:40px; border:0.5px solid var(--hairline); background:var(--surface);
      border-radius:50%; color:var(--text); cursor:pointer;
      transition:background .15s ease, transform .12s ease;
    }
    .ah__back:active, .ah__del:active { transform:scale(0.94); background:var(--bg); }
    .ah__del { color:var(--danger); }

    /* Quick-log preset chips (from user preferences / habits) */
    .presets { display:flex; gap:var(--space-2); overflow-x:auto; padding-bottom:2px; margin-bottom:var(--space-3); -webkit-overflow-scrolling:touch; scrollbar-width:none; }
    .presets::-webkit-scrollbar { display:none; }
    .preset-chip {
      flex:0 0 auto; padding:8px 14px; border-radius:999px;
      border:0.5px solid var(--hairline); background:var(--accent-soft); color:var(--accent);
      font-family:var(--font-app); font-size:13px; font-weight:500; cursor:pointer;
      white-space:nowrap; transition:transform .12s var(--ease-out);
    }
    .preset-chip:active { transform:scale(0.95); }

    .draft-banner { display:flex; align-items:center; gap:10px; margin-bottom:var(--space-3); padding:11px 12px; border:0.5px solid rgba(52,199,89,.28); border-radius:var(--radius-md); background:var(--success-soft); }
    .draft-banner__icon { width:34px; height:34px; display:flex; align-items:center; justify-content:center; flex-shrink:0; border-radius:10px; background:var(--surface); color:var(--success); }
    .draft-banner__copy { min-width:0; display:flex; flex:1; flex-direction:column; }
    .draft-banner__copy strong { font-size:11.5px; font-weight:600; }
    .draft-banner__copy small { color:var(--text-muted); font-size:10.5px; line-height:1.45; }
    .draft-banner > button { min-height:34px; padding:0 9px; border:0; border-radius:9px; background:var(--surface); color:var(--accent); font:600 11px var(--font-app); cursor:pointer; }

    /* Segment control */
    .seg { display:flex; background:var(--bg); border:0.5px solid var(--hairline); border-radius:12px; padding:4px; margin-bottom:var(--space-4); gap:4px; }
    .seg__b {
      flex:1; border:none; background:transparent; color:var(--text-muted); padding:10px;
      border-radius:9px; font-weight:500; cursor:pointer; font-family:var(--font-app);
      font-size:14px; transition:background 0.15s, color 0.15s;
    }
    .seg__b--expense { background:var(--danger-soft); color:var(--danger); }
    .seg__b--income { background:var(--success-soft); color:var(--success); }

    /* Wallet-first money source */
    .source-card { margin-bottom:var(--space-3); padding:var(--space-4); border:0.5px solid var(--hairline); border-radius:var(--radius-lg); background:var(--surface); overflow:hidden; }
    .source-card__head { display:flex; align-items:flex-start; justify-content:space-between; gap:var(--space-3); margin-bottom:var(--space-3); }
    .source-card__head h2 { font-size:15px; }
    .source-card__head p { margin:2px 0 0; color:var(--text-muted); font-size:11.5px; line-height:1.55; }
    .step-badge { width:26px; height:26px; display:flex; align-items:center; justify-content:center; flex-shrink:0; border-radius:50%; background:var(--accent-soft); color:var(--accent); font-size:12px; font-weight:600; }
    .wallet-picker { display:flex; gap:var(--space-2); margin:0 calc(var(--space-4) * -1); padding:0 var(--space-4) 2px; overflow-x:auto; scroll-snap-type:x proximity; scrollbar-width:none; -webkit-overflow-scrolling:touch; }
    .wallet-picker::-webkit-scrollbar { display:none; }
    .wallet-option { position:relative; flex:0 0 min(300px, calc(100vw - 62px)); min-height:68px; display:flex; align-items:center; gap:var(--space-3); padding:11px 38px 11px 11px; border:0.5px solid var(--hairline); border-radius:14px; background:var(--surface-2); color:var(--text); text-align:left; font-family:var(--font-app); cursor:pointer; scroll-snap-align:start; transition:border-color .15s, background .15s, transform .1s; }
    .wallet-option:active { transform:scale(.98); }
    .wallet-option--on { border-color:var(--accent); background:var(--accent-soft); }
    .wallet-option__icon { width:40px; height:40px; display:flex; align-items:center; justify-content:center; flex-shrink:0; border-radius:12px; background:var(--surface); color:var(--text-muted); }
    .wallet-option--on .wallet-option__icon { color:var(--accent); }
    .wallet-option__copy { min-width:0; display:flex; flex-direction:column; flex:1; }
    .wallet-option__copy strong { overflow:hidden; text-overflow:ellipsis; white-space:nowrap; font-size:13.5px; font-weight:600; }
    .wallet-option__copy small { overflow:hidden; text-overflow:ellipsis; white-space:nowrap; color:var(--text-muted); font-size:11px; line-height:1.5; }
    .wallet-option__check { position:absolute; right:12px; top:50%; width:20px; height:20px; display:flex; align-items:center; justify-content:center; border:1px solid var(--text-tertiary); border-radius:50%; color:transparent; transform:translateY(-50%); }
    .wallet-option--on .wallet-option__check { border-color:var(--accent); background:var(--accent); color:var(--accent-text); }
    .wallet-option--outside { color:var(--text-muted); }
    .no-wallet { width:100%; min-height:54px; display:flex; align-items:center; gap:var(--space-2); padding:0 var(--space-3); border:0.5px dashed var(--hairline); border-radius:var(--radius-md); background:var(--surface-2); color:var(--text-muted); font-family:var(--font-app); text-align:left; cursor:pointer; }
    .no-wallet span { flex:1; font-size:12px; }
    .no-wallet strong { color:var(--accent); font-size:12px; font-weight:600; }
    .source-card__divider { height:.5px; margin:var(--space-4) 0 var(--space-3); background:var(--hairline); }
    .currency-head { display:flex; align-items:baseline; justify-content:space-between; gap:var(--space-2); margin-bottom:var(--space-2); }
    .currency-head > span { font-size:12px; font-weight:600; }
    .currency-head small { color:var(--text-muted); font-size:10.5px; text-align:right; }
    .currency-options { display:grid; grid-template-columns:repeat(auto-fit,minmax(140px,1fr)); gap:var(--space-2); }
    .currency-choice { min-width:0; min-height:58px; display:flex; align-items:center; gap:9px; padding:9px 11px; border:0.5px solid var(--hairline); border-radius:13px; background:var(--surface-2); color:var(--text); text-align:left; font-family:var(--font-app); cursor:pointer; }
    .currency-choice--on { border-color:var(--accent); background:var(--accent-soft); }
    .currency-choice__symbol { width:34px; height:34px; display:flex; align-items:center; justify-content:center; flex-shrink:0; border-radius:10px; background:var(--surface); color:var(--text); font-size:16px; font-weight:600; }
    .currency-choice--on .currency-choice__symbol { color:var(--accent); }
    .currency-choice__copy { flex:1; min-width:0; display:flex; flex-direction:column; }
    .currency-choice__copy strong { font-size:13px; font-weight:600; }
    .currency-choice__copy small { overflow:hidden; text-overflow:ellipsis; white-space:nowrap; color:var(--text-muted); font-size:10.5px; line-height:1.5; }
    .currency-choice__dot { width:16px; height:16px; flex-shrink:0; border:1px solid var(--text-tertiary); border-radius:50%; }
    .currency-choice--on .currency-choice__dot { border:5px solid var(--accent); background:var(--surface); }
    .no-funds { grid-column:1 / -1; display:flex; align-items:flex-start; gap:10px; padding:12px; border-radius:var(--radius-md); background:var(--warning-soft); color:var(--warning); }
    .no-funds > svg { flex-shrink:0; margin-top:2px; }
    .no-funds > span { display:flex; flex-direction:column; }
    .no-funds strong { color:var(--text); font-size:12px; }
    .no-funds small { color:var(--text-muted); font-size:11px; line-height:1.55; }
    .balance-feedback { display:flex; align-items:center; justify-content:space-between; gap:var(--space-3); margin-top:var(--space-3); padding-top:var(--space-3); border-top:0.5px solid var(--hairline); font-size:11.5px; }
    .balance-feedback strong { font-size:12px; font-weight:600; }
    .balance-feedback--ok { color:var(--text-muted); }
    .balance-feedback--ok strong { color:var(--success); }
    .balance-feedback--error { color:var(--danger); }
    .balance-feedback--error strong { color:var(--danger); }

    /* Amount card */
    .amount-card {
      background:var(--surface); border:0.5px solid var(--hairline);
      border-radius:var(--radius-lg); padding:var(--space-5);
      margin-bottom:var(--space-4); display:flex; flex-direction:column; align-items:center; gap:var(--space-2);
    }
    .amount-card__top { width:100%; display:flex; align-items:center; justify-content:space-between; gap:var(--space-3); color:var(--text-muted); font-size:11.5px; }
    .amount-card__top > strong { color:var(--accent); font-size:12px; }
    .opening-currencies { display:flex; padding:2px; border-radius:999px; background:var(--surface-2); }
    .opening-currencies button { min-height:30px; padding:0 10px; border:0; border-radius:999px; background:transparent; color:var(--text-muted); font:500 11px var(--font-app); cursor:pointer; }
    .opening-currencies .opening-currencies__button--on { background:var(--surface); color:var(--accent); box-shadow:0 1px 3px rgba(0,0,0,.08); }
    .amount__disp {
      min-width:0; min-height:58px; display:flex; align-items:center; justify-content:center; gap:8px; width:100%;
      color:var(--text); font-size:clamp(36px,11vw,48px); font-weight:600; line-height:1.1;
    }
    .amount__disp .money { max-width:calc(100% - 42px); overflow-x:auto; text-align:center; scrollbar-width:none; }
    .amount__disp .money::-webkit-scrollbar { display:none; }
    .amount__symbol { color:var(--text-muted); font-size:.58em; }
    .amount__disp--empty { color:var(--text-muted); }
    .amount__preview { font-size:15px; font-weight:500; color:var(--text-muted); font-variant-numeric:tabular-nums; margin-top:2px; }

    /* Numpad */
    .numpad { display:grid; grid-template-columns:repeat(3,1fr); gap:8px; margin-bottom:var(--space-5); }
    .numpad--ops { grid-template-columns:repeat(4,1fr); margin-bottom:8px; }
    .numpad__btn--op { color:var(--accent); font-size:19px; font-weight:600; padding:11px; }
    .numpad__btn {
      background:var(--surface); border:0.5px solid var(--hairline); border-radius:12px;
      padding:14px; font-size:22px; font-weight:500; font-family:var(--font-app);
      color:var(--text); cursor:pointer; display:flex; align-items:center; justify-content:center;
      transition:background 0.1s, transform 0.1s;
    }
    .numpad__btn:active { background:var(--bg); transform:scale(0.95); }

    /* Labels */
    .lbl { font-size:12.5px; color:var(--text-muted); font-weight:500; margin:var(--space-4) 0 var(--space-2); letter-spacing:0.02em; }

    /* Category grid */
    .cats { display:grid; grid-template-columns:repeat(3,1fr); gap:var(--space-2); }
    .cat {
      display:flex; flex-direction:column; align-items:center; justify-content:center; gap:6px;
      padding:12px var(--space-2); background:var(--surface);
      border:0.5px solid var(--hairline); border-radius:var(--radius-md); min-height:74px;
      cursor:pointer; font-family:var(--font-app); transition:border-color 0.15s, background 0.15s;
    }
    .cat--on { border-color:var(--accent); background:var(--accent-soft); }
    .cat--on .cat__n { color:var(--accent); }
    .cat--on .cat__ic { color:var(--accent); }
    .cat__ic { display:flex; align-items:center; justify-content:center; color:var(--text-muted); }
    .cat__ic svg { width:22px; height:22px; display:block; }
    .cat__n { font-size:12px; line-height:1.4; text-align:center; color:var(--text); font-weight:500; }

    /* Optional note/date details stay compact until needed. */
    .details-card { margin-top:var(--space-4); border:0.5px solid var(--hairline); border-radius:var(--radius-lg); background:var(--surface); overflow:hidden; }
    .details-card__toggle { width:100%; min-height:64px; display:flex; align-items:center; gap:var(--space-3); padding:10px var(--space-3); border:0; background:transparent; color:var(--text); text-align:left; font-family:var(--font-app); cursor:pointer; }
    .details-card__toggle:active { background:var(--surface-2); }
    .details-card__icon { width:38px; height:38px; display:flex; align-items:center; justify-content:center; flex-shrink:0; border-radius:11px; background:var(--surface-2); color:var(--text-muted); }
    .details-card--open .details-card__icon { background:var(--accent-soft); color:var(--accent); }
    .details-card__copy { min-width:0; display:flex; flex:1; flex-direction:column; }
    .details-card__copy strong { font-size:13px; font-weight:600; }
    .details-card__copy small { overflow:hidden; text-overflow:ellipsis; white-space:nowrap; color:var(--text-muted); font-size:10.5px; line-height:1.5; }
    .details-card__chevron { flex-shrink:0; color:var(--text-tertiary); transition:transform .18s ease; }
    .details-card--open .details-card__chevron { transform:rotate(90deg); }
    .details-card__body { display:flex; flex-direction:column; gap:var(--space-3); padding:var(--space-3); border-top:0.5px solid var(--hairline); }
    .detail-field { display:flex; flex-direction:column; gap:5px; color:var(--text-muted); font-size:11.5px; }

    /* Fields — 16px min to stop iOS focus-zoom */
    .field {
      width:100%; background:var(--surface); border:0.5px solid var(--hairline);
      border-radius:var(--radius-md); padding:13px var(--space-3); min-height:48px;
      font-size:16px; font-family:var(--font-app); color:var(--text); outline:none;
      transition:border-color 0.15s;
    }
    .field:focus { border-color:var(--accent); }

    /* Stored receipt photo (edit mode) */
    .receipt-img {
      width:100%; max-height:320px; object-fit:contain; display:block;
      background:var(--surface); border:0.5px solid var(--hairline); border-radius:var(--radius-md);
    }

    .err { color:var(--danger); font-size:13px; margin-top:var(--space-2); }
    .save-hint { color:var(--text-muted); font-size:12.5px; margin-top:var(--space-2); text-align:center; }

    .save {
      width:100%; margin-top:var(--space-5); background:var(--accent); color:var(--accent-text);
      border:none; border-radius:var(--radius-md); padding:15px; font-size:15px; font-weight:600;
      cursor:pointer; font-family:var(--font-app); transition:opacity 0.15s;
    }
    .save--expense { background:var(--danger); }
    .save--income { background:var(--success); }
    .save:disabled { opacity:0.45; cursor:not-allowed; }

    @media (max-width:380px) {
      .source-card { padding:var(--space-3); }
      .wallet-picker { margin-inline:calc(var(--space-3) * -1); padding-inline:var(--space-3); }
      .wallet-option { flex-basis:calc(100vw - 50px); }
      .currency-options { grid-template-columns:1fr; }
      .amount-card { padding:var(--space-4); }
    }
  `],
})
export class AddTransactionComponent implements OnInit, OnDestroy {
  private api = inject(ApiService);
  private router = inject(Router);
  private route = inject(ActivatedRoute);
  private tg = inject(TelegramService);
  private sanitizer = inject(DomSanitizer);
  private auth = inject(AuthService);

  protected type = signal<TxType>('Expense');
  protected prefs = inject(PrefsService);
  protected currency = this.prefs.currency;
  protected amountStr = signal<string>('0');
  /** Evaluated numeric amount (supports math expressions like "20+15"). */
  protected get amount(): number {
    const v = this.parseAmount(this.amountStr());
    return isFinite(v) && v > 0 ? v : 0;
  }
  /** Grouped live preview, e.g. "= 35,000៛". Empty for a plain incomplete entry. */
  protected preview = computed<string>(() => {
    const raw = this.amountStr();
    const v = this.parseAmount(raw);
    if (!isFinite(v) || v <= 0) return '';
    // Skip the preview for a plain single number with no separators worth showing.
    if (raw === String(v) && v < 1000) return '';
    return formatMinor(toMinor(v, this.currency()), this.currency());
  });
  protected note = '';
  protected date = new Date().toISOString().slice(0, 10);
  protected detailsOpen = signal(false);
  protected draftRestored = signal(false);
  protected categoryId = signal<number | null>(null);
  protected allCats = signal<CategoryDto[]>([]);
  protected wallets = signal<WalletDto[]>([]);
  protected walletId = signal<number | null>(null);
  protected readonly supportedCurrencies = SUPPORTED_CURRENCIES;
  private originalMovement = signal<OriginalWalletMovement | null>(null);
  protected busy = signal(false);
  protected err = signal<string | null>(null);
  protected editId = signal<number | null>(null);
  protected sourceKind = signal<'OpeningBalance' | 'ProtectedTransfer' | null>(null);
  protected canDelete = signal(true);
  protected isOpeningBalance = computed(() => this.sourceKind() === 'OpeningBalance');
  protected latitude = signal<number | null>(null);
  protected longitude = signal<number | null>(null);
  protected placeName = signal<string | null>(null);

  /** One-tap quick-log presets (saved in Settings, else habit-derived server-side). */
  protected presetsList = signal<Preset[]>([]);

  /** Stored receipt photo (edit mode). blob: URLs need explicit trust — Angular's
   * sanitizer strips them from [src] otherwise. */
  protected receiptUrl = signal<SafeUrl | null>(null);
  private receiptObjectUrl: string | null = null;
  private suppressDraft = false;

  // Frequency smarts (derived from recent history, no AI): how often each category
  // is used, and the most common amount per category for one-tap pre-fill.
  private usageCount = signal<Map<number, number>>(new Map());
  private usualAmount = new Map<number, { minor: number; currency: Currency }>();

  // Most-used categories first, falling back to the seeded order for ties.
  protected categories = computed(() => {
    const counts = this.usageCount();
    return this.allCats()
      .filter((c) => c.type === this.type())
      .sort((a, b) => (counts.get(b.id) ?? 0) - (counts.get(a.id) ?? 0));
  });

  protected selectedWallet = computed(() =>
    this.wallets().find((wallet) => wallet.id === this.walletId()) ?? null,
  );

  /** Income can add either currency. Expense can only use money held by the wallet. */
  protected availableCurrencies = computed<Currency[]>(() => {
    if (this.isOpeningBalance() || this.type() === 'Income') return [...SUPPORTED_CURRENCIES];
    const wallet = this.selectedWallet();
    return wallet ? expenseCurrencies(wallet, this.originalMovement()) : [...SUPPORTED_CURRENCIES];
  });

  protected insufficientBalance = computed(() => {
    if (this.isOpeningBalance() || this.type() !== 'Expense' || this.amount <= 0) return false;
    const wallet = this.selectedWallet();
    if (!wallet) return false;
    if (!this.availableCurrencies().includes(this.currency())) return false;
    return toMinor(this.amount, this.currency()) > this.spendableFor(wallet, this.currency());
  });

  protected canSave(): boolean {
    if (this.amount <= 0 || (!this.isOpeningBalance() && this.categoryId() === null)) return false;
    if (this.isOpeningBalance() || this.type() === 'Income' || !this.selectedWallet()) return true;
    return this.availableCurrencies().includes(this.currency()) && !this.insufficientBalance();
  }

  ngOnInit(): void {
    const idParam = this.route.snapshot.paramMap.get('id');
    if (!idParam) this.restoreDraft();

    const requestedType = this.route.snapshot.queryParamMap.get('type');
    if (requestedType === 'Income' || requestedType === 'Expense') {
      if (this.type() !== requestedType) this.categoryId.set(null);
      this.type.set(requestedType);
    }

    this.api.listCategories().subscribe({
      next: (cs) => {
        this.allCats.set(cs);
        const selected = this.categoryId();
        if (selected !== null && !cs.some((category) => category.id === selected && category.type === this.type())) {
          this.categoryId.set(null);
        }
        this.persistDraft();
      },
      error: () => {},
    });
    this.api.listWallets().subscribe({
      next: (ws) => {
        this.wallets.set(ws);
        // Pre-select the last-used wallet (if it still exists) so money keeps getting
        // assigned — otherwise wallet balances look empty. Only when not editing.
        if (this.editId() === null && this.walletId() !== null && !ws.some((wallet) => wallet.id === this.walletId())) {
          this.walletId.set(null);
        }
        if (this.editId() === null && this.walletId() === null) {
          const last = this.prefs.lastWalletId();
          if (last != null && ws.some((w) => w.id === last)) {
            this.walletId.set(last);
          } else if (ws.length > 0) {
            // Put new records in a real wallet by default. Users can still choose
            // "គ្មាន", but the common path no longer creates unexplained cash.
            this.walletId.set(ws[0].id);
          }
        }
        this.reconcileCurrency();
        this.persistDraft();
      },
      error: () => {},
    });
    this.loadUsageStats();

    // Preset chips only make sense for a fresh entry, not while editing.
    if (!idParam) {
      this.api.getPresets().subscribe({
        next: (ps) => this.presetsList.set(ps),
        error: () => { /* non-fatal — just no chips */ },
      });
    }

    // Capture geolocation (opt-out via Settings), then reverse-geocode to a place name.
    if (this.prefs.locationEnabled() && navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          this.latitude.set(pos.coords.latitude);
          this.longitude.set(pos.coords.longitude);
          this.reverseGeocode(pos.coords.latitude, pos.coords.longitude);
        },
        () => {}, // Ignore errors (e.g. user denied)
        { timeout: 10000, enableHighAccuracy: false }
      );
    }

    if (idParam) {
      const id = Number(idParam);
      this.editId.set(id);
      this.detailsOpen.set(true);
      this.api.getTransaction(id).subscribe({
        next: (t) => {
          this.sourceKind.set(t.sourceKind ?? (t.isTransfer && t.note === 'សមតុល្យដើម' ? 'OpeningBalance' : (t.isTransfer ? 'ProtectedTransfer' : null)));
          this.canDelete.set(t.canDelete ?? (!t.isTransfer || t.note === 'សមតុល្យដើម'));
          this.type.set(t.type);
          this.prefs.setCurrency(t.amount.currency);
          const amountNum = t.amount.currency === 'USD' ? t.amount.amountMinor / 100 : t.amount.amountMinor;
          this.amountStr.set(amountNum.toString());
          this.note = t.note || '';
          this.date = (t.occurredAt || new Date().toISOString()).slice(0, 10);
          this.categoryId.set(t.categoryId ?? null);
          this.walletId.set(t.walletId ?? null);
          this.originalMovement.set({
            walletId: t.walletId ?? null,
            currency: t.amount.currency,
            amountMinor: t.amount.amountMinor,
            type: t.type,
          });
          this.reconcileCurrency();
        },
        error: () => {},
      });
      this.api.getTransactionImage(id).subscribe({
        next: (blob) => {
          this.receiptObjectUrl = URL.createObjectURL(blob);
          this.receiptUrl.set(this.sanitizer.bypassSecurityTrustUrl(this.receiptObjectUrl));
        },
        error: () => { /* 404 = no photo attached — fine */ },
      });
    }
  }

  ngOnDestroy(): void {
    this.persistDraft();
    if (this.receiptObjectUrl) URL.revokeObjectURL(this.receiptObjectUrl);
  }

  // bypassSecurityTrustHtml so Angular doesn't strip the inline SVG. Source is
  // hard-coded in category-icon.ts, never user input.
  getIcon(c: CategoryDto): SafeHtml {
    return this.sanitizer.bypassSecurityTrustHtml(categoryIconSvg(c.nameKh, this.type()));
  }

  setType(t: TxType): void {
    this.tg.haptic();
    this.type.set(t);
    this.categoryId.set(null);
    this.err.set(null);
    this.reconcileCurrency();
    this.persistDraft();
  }

  selectWallet(walletId: number | null): void {
    this.tg.haptic();
    this.walletId.set(walletId);
    this.err.set(null);
    this.reconcileCurrency();
    this.persistDraft();
  }

  selectCurrency(currency: Currency): void {
    if (!this.isOpeningBalance() && !this.availableCurrencies().includes(currency)) return;
    this.tg.haptic();
    this.prefs.setCurrency(currency);
    this.err.set(null);
    this.persistDraft();
  }

  createWallet(): void {
    this.persistDraft();
    this.router.navigateByUrl('/wallets/new');
  }

  protected toggleDetails(): void {
    this.detailsOpen.update((open) => !open);
    this.tg.haptic();
  }

  protected detailsSummary(): string {
    const parts: string[] = [];
    if (this.note.trim()) parts.push(this.note.trim());
    parts.push(this.date === new Date().toISOString().slice(0, 10) ? 'ថ្ងៃនេះ' : this.date);
    if (this.receiptUrl()) parts.push('មានវិក្កយបត្រ');
    return parts.join(' · ');
  }

  protected updateNote(value: string): void {
    this.note = value;
    this.persistDraft();
  }

  protected updateDate(value: string): void {
    this.date = value;
    this.persistDraft();
  }

  protected discardDraft(): void {
    clearTransactionDraft();
    this.amountStr.set('0');
    this.categoryId.set(null);
    this.note = '';
    this.date = new Date().toISOString().slice(0, 10);
    this.detailsOpen.set(false);
    this.draftRestored.set(false);
    this.err.set(null);
    this.tg.haptic();
  }

  protected walletBalanceSummary(wallet: WalletDto): string {
    const balances = SUPPORTED_CURRENCIES
      .map((currency) => ({ currency, amountMinor: walletBalanceMinor(wallet, currency) }))
      .filter((balance) => balance.amountMinor !== 0);
    if (balances.length === 0) return 'មិនមានសមតុល្យ';
    return balances.map((balance) => formatMinor(balance.amountMinor, balance.currency)).join(' · ');
  }

  protected fmtWalletBalance(currency: Currency): string {
    const wallet = this.selectedWallet();
    return formatMinor(wallet ? walletBalanceMinor(wallet, currency) : 0, currency);
  }

  protected fmtSpendable(currency: Currency): string {
    const wallet = this.selectedWallet();
    return formatMinor(wallet ? this.spendableFor(wallet, currency) : 0, currency);
  }

  protected fmtRemaining(): string {
    const wallet = this.selectedWallet();
    const currency = this.currency();
    if (!wallet) return formatMinor(0, currency);
    const remaining = this.spendableFor(wallet, currency) - toMinor(this.amount, currency);
    return formatMinor(Math.max(remaining, 0), currency);
  }
  protected fmtPreset(p: Preset): string {
    return formatMinor(p.amountMinor, p.currency);
  }

  /** Fill the whole form from a preset: amount, currency, note, and the learned category. */
  applyPreset(p: Preset): void {
    this.tg.haptic();
    this.type.set('Expense');
    this.reconcileCurrency();
    if (!this.canUseExpenseCurrency(p.currency, p.amountMinor)) {
      this.err.set(`កាបូបនេះមិនមានសមតុល្យ ${p.currency} គ្រប់គ្រាន់សម្រាប់គំរូនេះទេ`);
      this.persistDraft();
      return;
    }
    this.err.set(null);
    this.prefs.setCurrency(p.currency);
    const display = p.currency === 'USD' ? p.amountMinor / 100 : p.amountMinor;
    this.amountStr.set(String(display));
    this.note = p.label;
    this.persistDraft();
    this.suggestFromNote();
  }

  /** Ask the server which category this user usually files the note keyword under.
   * Only fills the gap — never overrides a category the user already picked. */
  suggestFromNote(): void {
    const kw = this.note.trim();
    if (!kw || this.categoryId() !== null) return;
    this.api.suggestCategory(kw, this.type()).subscribe({
      next: (r) => {
        if (r.category && this.categoryId() === null && this.allCats().some((c) => c.id === r.category!.id)) {
          this.categoryId.set(r.category.id);
          this.persistDraft();
        }
      },
      error: () => { /* suggestion is best-effort */ },
    });
  }

  selectCategory(id: number): void {
    this.tg.haptic();
    this.categoryId.set(id);
    // Pre-fill the usual amount for this category when adding and nothing typed yet.
    if (!this.editId() && this.amountStr() === '0') {
      const usual = this.usualAmount.get(id);
      if (usual && usual.minor > 0 && this.canUseExpenseCurrency(usual.currency, usual.minor)) {
        this.prefs.setCurrency(usual.currency);
        const display = usual.currency === 'USD' ? usual.minor / 100 : usual.minor;
        this.amountStr.set(String(display));
      }
    }
    this.persistDraft();
  }

  private spendableFor(wallet: WalletDto, currency: Currency): number {
    return spendableBalanceMinor(wallet, currency, this.originalMovement());
  }

  private canUseExpenseCurrency(currency: Currency, amountMinor: number): boolean {
    if (this.type() !== 'Expense') return true;
    const wallet = this.selectedWallet();
    if (!wallet) return true;
    return this.availableCurrencies().includes(currency)
      && amountMinor <= this.spendableFor(wallet, currency);
  }

  /** Keep the amount currency valid whenever the type, wallet, or wallet data changes. */
  private reconcileCurrency(): void {
    const available = this.availableCurrencies();
    if (!available.includes(this.currency()) && available.length > 0) {
      this.prefs.setCurrency(available[0]);
    }
  }

  private restoreDraft(): void {
    const draft = loadTransactionDraft();
    const ownerId = this.auth.user()?.id ?? null;
    if (!draft || (draft.ownerId !== null && ownerId !== null && draft.ownerId !== ownerId)) {
      if (draft) clearTransactionDraft();
      return;
    }

    this.type.set(draft.type);
    this.amountStr.set(draft.amountStr);
    this.prefs.setCurrency(draft.currency);
    this.categoryId.set(draft.categoryId);
    this.walletId.set(draft.walletId);
    this.note = draft.note;
    this.date = draft.date;
    this.detailsOpen.set(!!draft.note.trim() || draft.date !== new Date().toISOString().slice(0, 10));
    this.draftRestored.set(true);
  }

  private persistDraft(): void {
    if (this.suppressDraft || this.editId() !== null) return;
    const draft: TransactionDraft = {
      version: 1,
      ownerId: this.auth.user()?.id ?? null,
      type: this.type(),
      amountStr: this.amountStr(),
      currency: this.currency(),
      categoryId: this.categoryId(),
      walletId: this.walletId(),
      note: this.note,
      date: this.date,
      savedAt: Date.now(),
    };
    saveTransactionDraft(draft);
  }

  /** Build usage counts + most-common amount per category from the last two months. */
  private loadUsageStats(): void {
    const now = new Date();
    const cur = financeMonthKey(now);
    const prev = financeMonthKey(new Date(now.getFullYear(), now.getMonth() - 1, 15));
    forkJoin([this.api.listTransactions(cur), this.api.listTransactions(prev)]).subscribe({
      next: ([a, b]) => {
        const counts = new Map<number, number>();
        const amountTallies = new Map<number, Map<string, number>>();
        for (const t of [...a, ...b]) {
          if (t.categoryId == null) continue;
          counts.set(t.categoryId, (counts.get(t.categoryId) ?? 0) + 1);
          const key = `${t.amount.amountMinor}|${t.amount.currency}`;
          let tally = amountTallies.get(t.categoryId);
          if (!tally) { tally = new Map(); amountTallies.set(t.categoryId, tally); }
          tally.set(key, (tally.get(key) ?? 0) + 1);
        }
        const usual = new Map<number, { minor: number; currency: Currency }>();
        for (const [catId, tally] of amountTallies) {
          let bestKey = ''; let bestN = 0;
          for (const [k, n] of tally) if (n > bestN) { bestN = n; bestKey = k; }
          if (bestKey) {
            const [minorStr, c] = bestKey.split('|');
            usual.set(catId, { minor: Number(minorStr), currency: c as Currency });
          }
        }
        this.usualAmount = usual;
        this.usageCount.set(counts);
      },
      error: () => { /* stats are best-effort; ignore failures */ },
    });
  }
  // Physical keyboard support (desktop Telegram + PWA): digits, operators,
  // Backspace and Enter mirror the on-screen pad. Ignored while typing in a field.
  @HostListener('document:keydown', ['$event'])
  onKeydown(e: KeyboardEvent): void {
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;
    const k = e.key;
    if (k >= '0' && k <= '9') this.numpadTap(k);
    else if (k === '.') this.numpadTap('.');
    else if (k === '+') this.numpadTap('+');
    else if (k === '-') this.numpadTap('−');
    else if (k === '*' || k === 'x' || k === 'X') this.numpadTap('×');
    else if (k === 'Backspace') this.numpadTap('back');
    else if (k === 'Enter') { if (this.canSave() && !this.busy()) this.save(); }
    else return;
    e.preventDefault();
  }

  private static readonly OPS = '+-*/×−÷';
  numpadTap(val: string): void {
    this.tg.haptic();
    let curr = this.amountStr();
    const last = curr.slice(-1);
    const lastIsOp = AddTransactionComponent.OPS.includes(last);

    if (val === 'back') {
      curr = curr.length > 1 ? curr.slice(0, -1) : '0';
    } else if (val === '.') {
      const seg = curr.split(/[+\-*/×−÷]/).pop() ?? '';
      if (!seg.includes('.')) curr += seg === '' ? '0.' : '.';
    } else if (val === '000') {
      if (curr !== '0' && !lastIsOp) curr += '000';
    } else if (AddTransactionComponent.OPS.includes(val)) {
      if (curr === '0') return;                       // no leading operator
      curr = lastIsOp ? curr.slice(0, -1) + val : curr + val;  // replace a trailing operator
    } else {                                          // a digit
      curr = curr === '0' ? val : curr + val;
    }
    this.amountStr.set(curr);
    this.persistDraft();
  }

  /** Parse a typed amount expression ("20+15", "5k", "1.2m") into a number. CSP-safe (no eval). */
  private parseAmount(expr: string): number {
    let s = expr.replace(/×/g, '*').replace(/÷/g, '/').replace(/−/g, '-').trim();
    s = s.replace(/(\d+(?:\.\d+)?)\s*[kK]/g, (_m, n) => String(Number(n) * 1000));
    s = s.replace(/(\d+(?:\.\d+)?)\s*[mM]/g, (_m, n) => String(Number(n) * 1000000));
    s = s.replace(/[+\-*/.]+$/, '');                  // drop a dangling operator/dot
    if (s === '' || !/^[\d.+\-*/\s]+$/.test(s)) return NaN;
    return this.evalArith(s);
  }

  /** Tiny shunting-yard evaluator for + − × ÷ over non-negative numbers. */
  private evalArith(s: string): number {
    const tokens = s.match(/\d+(?:\.\d+)?|[+\-*/]/g);
    if (!tokens) return NaN;
    const out: number[] = [];
    const ops: string[] = [];
    const prec: Record<string, number> = { '+': 1, '-': 1, '*': 2, '/': 2 };
    const apply = (): void => {
      const op = ops.pop()!; const b = out.pop()!; const a = out.pop()!;
      out.push(op === '+' ? a + b : op === '-' ? a - b : op === '*' ? a * b : a / b);
    };
    let expectNum = true;
    for (const t of tokens) {
      if (/^\d/.test(t)) { out.push(Number(t)); expectNum = false; }
      else {
        if (expectNum) return NaN;
        while (ops.length && prec[ops[ops.length - 1]] >= prec[t]) apply();
        ops.push(t); expectNum = true;
      }
    }
    while (ops.length) apply();
    return out.length === 1 ? out[0] : NaN;
  }
  back(): void {
    this.router.navigateByUrl('/home');
  }

  /** Best-effort reverse geocode (OpenStreetMap Nominatim) → a short place label.
   * Never blocks saving: failures are silently ignored. */
  private reverseGeocode(lat: number, lon: number): void {
    const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lon}&zoom=18&addressdetails=1`;
    fetch(url, { headers: { 'Accept': 'application/json' } })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!d) return;
        const a = d.address ?? {};
        // Prefer a specific place (shop/amenity/road), fall back to area then display_name.
        const name = a.shop || a.amenity || a.building || a.road || a.neighbourhood
          || a.suburb || a.village || a.town || a.city
          || (typeof d.display_name === 'string' ? d.display_name.split(',')[0] : null);
        if (name) this.placeName.set(String(name).slice(0, 200));
      })
      .catch(() => {});
  }

  save(): void {
    if (!this.canSave()) return;
    this.busy.set(true);
    this.err.set(null);
    const dto = {
      type: this.type(),
      amountMinor: toMinor(this.amount, this.currency()),
      currency: this.currency(),
      categoryId: this.categoryId(),
      note: this.note || null,
      occurredAt: new Date(this.date).toISOString(),
      rateSnapshot: this.currency() === 'USD' ? (this.auth.user()?.usdToKhrRate || 4100) : null,
      walletId: this.walletId(),
      latitude: this.latitude(),
      longitude: this.longitude(),
      placeName: this.placeName(),
    };
    const id = this.editId();
    const req$ = id ? this.api.updateTransaction(id, dto) : this.api.createTransaction(dto);
    req$.subscribe({
      next: () => {
        // Remember the wallet so it's pre-selected next time.
        this.prefs.setLastWallet(this.walletId());
        this.suppressDraft = true;
        clearTransactionDraft();
        this.tg.haptic();
        this.router.navigateByUrl('/home');
      },
      error: (e) => {
        this.busy.set(false);
        this.err.set(this.saveError(e, 'រក្សាទុកមិនបាន'));
      },
    });
  }

  async remove(): Promise<void> {
    const id = this.editId();
    if (!id || !this.canDelete() || this.busy()) return;
    if (!(await this.tg.confirm('លុបប្រតិបត្តិការនេះ?'))) return;
    this.busy.set(true);
    this.api.deleteTransaction(id).subscribe({
      next: () => { this.tg.haptic(); this.router.navigateByUrl('/home'); },
      error: (e) => { this.busy.set(false); this.err.set(this.saveError(e, 'លុបមិនបាន')); },
    });
  }

  /** Build a useful error: server message, else a fallback with the HTTP status. */
  private saveError(e: { status?: number; error?: { error?: string } }, fallback: string): string {
    if (e?.error?.error) return e.error.error;
    const s = e?.status ?? 0;
    if (s === 401) return 'សូមចូលប្រើឡើងវិញ (401)'; // session expired — re-login
    if (s === 0) return 'ភ្ជាប់ម៉ាស៊ីនមេមិនបាន (network)';
    return `${fallback} (${s})`;
  }
}
