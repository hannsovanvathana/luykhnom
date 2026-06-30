import { Component, OnInit, computed, effect, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { DatePipe } from '@angular/common';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';
import { ApiService } from '../../core/api.service';
import { TelegramService } from '../../core/telegram.service';
import { AuthService } from '../../core/auth.service';
import { PrefsService } from '../../core/prefs.service';
import { Currency, Money, TransactionDto, WalletDto } from '../../core/models';
import { formatMinor, toMinor } from '../../core/money';
import { categoryIconSvg } from '../../core/category-icon';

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

@Component({
  selector: 'app-wallets',
  imports: [FormsModule, DatePipe],
  template: `
    <div class="app-bar">
      <span class="app-bar__title">កាបូប</span>
      <button class="icon-btn" (click)="openNew()" aria-label="new">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" width="20" height="20"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
      </button>
    </div>

    @if (loading()) {
      <p class="muted">កំពុងផ្ទុក…</p>
    } @else if (wallets().length === 0) {
      <div class="empty">
        <span [innerHTML]="icon('wallet')"></span>
        <p>មិនទាន់មានកាបូបទេ</p>
        <button class="btn btn--primary empty__cta" (click)="openNew()">បង្កើតកាបូប</button>
      </div>
    } @else {
      <div class="networth">
        <div class="networth__top">
          <span class="networth__label">ទ្រព្យសរុប (Net worth)</span>
          <div class="nw-toggle">
            <button class="nw-tg" [class.nw-tg--on]="currency() === 'KHR'" (click)="prefs.setCurrency('KHR')">៛</button>
            <button class="nw-tg" [class.nw-tg--on]="currency() === 'USD'" (click)="prefs.setCurrency('USD')">$</button>
          </div>
        </div>
        <div class="money networth__v" [class.money--expense]="netWorthCombined() < 0">{{ fmtM(netWorthCombined(), currency()) }}</div>
        <div class="networth__alt">≈ {{ fmtM(netWorthAlt(), currency() === 'KHR' ? 'USD' : 'KHR') }} · 1$ = {{ rateText() }}៛</div>
      </div>
      <div class="list">
        @for (w of wallets(); track w.id) {
          <div class="wcard">
            <button class="wcard__open" (click)="openDetail(w)" aria-label="open wallet">
              <span class="wcard__ic" [innerHTML]="icon(w.icon)"></span>
              <span class="wcard__main">
                <span class="wcard__name">{{ w.name }}</span>
                <span class="money wcard__bal" [class.money--expense]="walletTotal(w) < 0">{{ fmtM(walletTotal(w), currency()) }}</span>
              </span>
              <svg class="wcard__chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" width="16" height="16"><polyline points="9 18 15 12 9 6"/></svg>
            </button>
            <div class="wcard__acts">
              <button class="wcard__act" (click)="openEdit(w)" aria-label="edit">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" width="17" height="17"><path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>
              </button>
              <button class="wcard__act wcard__act--share" (click)="openShare(w)" aria-label="share">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" width="17" height="17"><path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8"/><polyline points="16 6 12 2 8 6"/><line x1="12" y1="2" x2="12" y2="15"/></svg>
              </button>
              <button class="wcard__act wcard__act--del" (click)="remove(w)" aria-label="delete">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" width="17" height="17"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 01-2 2H8a2 2 0 01-2-2L5 6m3 0V4a2 2 0 012-2h4a2 2 0 012 2v2"/></svg>
              </button>
            </div>
          </div>
        }
      </div>

      @if (wallets().length >= 2) {
        <button class="btn btn--ghost transfer-btn" (click)="openTransfer()">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" width="18" height="18"><path d="M17 1l4 4-4 4"/><path d="M3 11V9a4 4 0 014-4h14"/><path d="M7 23l-4-4 4-4"/><path d="M21 13v2a4 4 0 01-4 4H3"/></svg>
          ផ្ទេរប្រាក់រវាងកាបូប
        </button>
      }
    }

    @if (showNew()) {
      <div class="sheet-backdrop" (click)="showNew.set(false)">
        <div class="sheet" (click)="$event.stopPropagation()">
          <div class="modal-handle"></div>
          <div class="sheet-head">
            <button class="sheet-head__btn" (click)="showNew.set(false)">បិទ</button>
            <h3 class="sheet-head__title">{{ editId() ? 'កែកាបូប' : 'កាបូបថ្មី' }}</h3>
            <button class="sheet-head__btn sheet-head__btn--save" (click)="save()" [disabled]="busy()">{{ busy() ? 'កំពុង…' : 'រក្សាទុក' }}</button>
          </div>
          <div class="sheet-body">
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
          </div>
        </div>
      </div>
    }

    @if (showTransfer()) {
      <div class="sheet-backdrop" (click)="showTransfer.set(false)">
        <div class="sheet" (click)="$event.stopPropagation()">
          <div class="modal-handle"></div>
          <div class="sheet-head">
            <button class="sheet-head__btn" (click)="showTransfer.set(false)">បិទ</button>
            <h3 class="sheet-head__title">ផ្ទេរប្រាក់</h3>
            <button class="sheet-head__btn sheet-head__btn--save" (click)="transfer()" [disabled]="busy()">{{ busy() ? 'កំពុង…' : 'ផ្ទេរ' }}</button>
          </div>
          <div class="sheet-body">
            <div class="form-group">
              <label>ពីកាបូប</label>
              <select class="field" [(ngModel)]="tFrom">
                @for (w of wallets(); track w.id) { <option [value]="w.id">{{ w.name }}</option> }
              </select>
            </div>
            <div class="form-group">
              <label>ទៅកាបូប</label>
              <select class="field" [(ngModel)]="tTo">
                @for (w of wallets(); track w.id) { <option [value]="w.id">{{ w.name }}</option> }
              </select>
            </div>
            <div class="form-group">
              <label>ចំនួន</label>
              <div class="input-with-cur">
                <input class="field" type="number" inputmode="decimal" [(ngModel)]="tAmount" placeholder="0" />
                <select class="field cur-select" [(ngModel)]="tCurrency">
                  <option value="KHR">KHR</option>
                  <option value="USD">USD</option>
                </select>
              </div>
            </div>
            @if (err()) { <p class="err">{{ err() }}</p> }
          </div>
        </div>
      </div>
    }

    @if (showDetail()) {
      <div class="sheet-backdrop" (click)="showDetail.set(false)">
        <div class="sheet" (click)="$event.stopPropagation()">
          <div class="modal-handle"></div>
          <div class="sheet-head">
            <span class="sheet-head__btn sheet-head__btn--spacer"></span>
            <h3 class="sheet-head__title">{{ detailWallet()?.name }}</h3>
            <button class="sheet-head__btn sheet-head__btn--save" (click)="showDetail.set(false)">បិទ</button>
          </div>
          @if (detailLoading()) {
            <p class="muted">កំពុងផ្ទុក…</p>
          } @else if (detailTxns().length === 0) {
            <div class="detail-empty">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" width="36" height="36"><rect x="4" y="3" width="16" height="18" rx="2"/><line x1="8" y1="9" x2="16" y2="9"/><line x1="8" y1="13" x2="13" y2="13"/></svg>
              <p>មិនទាន់មានប្រតិបត្តិការក្នុងកាបូបនេះទេ</p>
            </div>
          } @else {
            <div class="txn-list">
              @for (t of detailTxns(); track t.id) {
                <div class="txn hairline-b">
                  <div class="txn__chip txn__chip--{{ t.type.toLowerCase() }}" [innerHTML]="txnIcon(t)"></div>
                  <div class="txn__l">
                    <span class="txn__cat">{{ t.categoryNameKh ?? t.note ?? 'ផ្សេងៗ' }}</span>
                    <span class="txn__date">{{ t.occurredAt | date:'dd MMM yyyy' }}</span>
                  </div>
                  <span class="txn__amt" [class.txn__amt--in]="t.type === 'Income'" [class.txn__amt--out]="t.type === 'Expense'">
                    {{ t.type === 'Income' ? '+' : '−' }}{{ fmt(t.amount) }}
                  </span>
                </div>
              }
            </div>
          }
        </div>
      </div>
    }

    @if (showShare()) {
      <div class="sheet-backdrop" (click)="showShare.set(false)">
        <div class="sheet" (click)="$event.stopPropagation()">
          <div class="modal-handle"></div>
          <div class="sheet-head">
            <button class="sheet-head__btn" (click)="showShare.set(false)">បិទ</button>
            <h3 class="sheet-head__title">ចែករំលែកកាបូប</h3>
            <button class="sheet-head__btn sheet-head__btn--save" (click)="share()" [disabled]="busy()">{{ busy() ? 'កំពុង…' : 'ចែករំលែក' }}</button>
          </div>
          <div class="sheet-body">
            <div class="form-group">
              <label>ឈ្មោះអ្នកប្រើប្រាស់ Telegram (@username)</label>
              <input class="field" [(ngModel)]="sUsername" placeholder="@username" />
            </div>
            @if (err()) { <p class="err">{{ err() }}</p> }
          </div>
        </div>
      </div>
    }
  `,
  styles: [`
    :host { display:block; padding:var(--space-4); max-width:600px; margin:0 auto; width:100%; }
    .muted { color:var(--text-muted); font-size:14px; padding:var(--space-4) 0; text-align:center; }
    .empty__cta { width:auto; padding:11px 18px; margin-top:var(--space-2); }
    .empty span { display:flex; justify-content:center; color:var(--text-muted); margin-bottom:var(--space-2); }

    .list { display:flex; flex-direction:column; gap:var(--space-2); }
    .wcard { display:flex; align-items:center; background:var(--surface); border:0.5px solid var(--hairline); border-radius:var(--radius-lg); padding-right:var(--space-2); overflow:hidden; }
    /* The whole left area is one big tappable target → opens the wallet detail. */
    .wcard__open { flex:1; min-width:0; display:flex; align-items:center; gap:var(--space-3); background:none; border:none; cursor:pointer; font-family:var(--font-app); text-align:left; padding:var(--space-3) var(--space-4); color:var(--text); }
    .wcard__open:active { background:var(--surface-2); }
    .wcard__ic { width:44px; height:44px; border-radius:13px; display:inline-flex; align-items:center; justify-content:center; background:var(--accent-soft); color:var(--accent); flex-shrink:0; }
    .wcard__main { flex:1; min-width:0; display:flex; flex-direction:column; gap:2px; }
    .wcard__name { font-size:15px; font-weight:600; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
    .wcard__bal { font-size:16px; font-weight:700; text-align:left; font-variant-numeric:tabular-nums; }
    .wcard__chev { color:var(--text-tertiary); flex-shrink:0; }
    /* Action buttons: 38px tap targets, clearly separated by a hairline. */
    .wcard__acts { display:flex; align-items:center; gap:2px; padding-left:var(--space-2); border-left:0.5px solid var(--hairline); flex-shrink:0; }
    .wcard__act { width:38px; height:38px; border-radius:10px; display:flex; align-items:center; justify-content:center; background:none; border:none; color:var(--text-muted); cursor:pointer; transition:background .15s ease, color .15s ease; }
    .wcard__act:active { background:var(--surface-2); transform:scale(0.92); }
    .wcard__act--share { color:var(--accent); }
    .wcard__act--del:active { color:var(--danger); }

    .transfer-btn { display:flex; align-items:center; justify-content:center; gap:8px; margin-top:var(--space-4); }

    .networth { background:var(--surface); border:0.5px solid var(--hairline); border-radius:var(--radius-lg); padding:var(--space-4); margin-bottom:var(--space-3); }
    .networth__top { display:flex; align-items:center; justify-content:space-between; gap:var(--space-2); margin-bottom:4px; }
    .networth__label { font-size:12px; color:var(--text-muted); }
    .networth__v { font-size:clamp(22px, 7vw, 28px); font-weight:700; font-variant-numeric:tabular-nums; text-align:left; overflow-wrap:anywhere; }
    .networth__alt { font-size:12.5px; color:var(--text-muted); font-variant-numeric:tabular-nums; margin-top:3px; }
    .nw-toggle { display:flex; background:var(--bg); border:0.5px solid var(--hairline); border-radius:999px; padding:2px; gap:2px; }
    .nw-tg { min-width:28px; padding:3px 9px; border:none; background:transparent; color:var(--text-muted); border-radius:999px; font-size:13px; font-weight:600; cursor:pointer; font-family:var(--font-app); }
    .nw-tg--on { background:var(--surface); color:var(--accent); box-shadow:var(--shadow-sm); }
    .wcard__main { cursor:pointer; }
    .wcard__ic { cursor:pointer; }

    /* Bottom sheet: backdrop is a fixed flex container, the sheet is its child
       anchored to the bottom (align-items:flex-end). This does NOT rely on the
       sheet's own bottom:0 resolving to the viewport — robust even if an
       ancestor ever becomes a containing block. Telegram-safe height too. */
    .sheet-backdrop {
      /* Anchor to Telegram's LIVE viewport height (--tg-viewport), not the full
         stable height. Inside Telegram the mini app may be only partially
         expanded, so the visible area is shorter than --app-height; using the
         live value keeps the bottom-anchored sheet (and its Save button) inside
         the visible fold. Falls back to dvh outside Telegram. */
      position:fixed; top:0; left:0; right:0;
      height:var(--tg-viewport, var(--app-height, 100dvh)); z-index:1000;
      background:rgba(0,0,0,0.5);
      display:flex; align-items:flex-end; justify-content:center;
      animation:fade-in .2s var(--ease-out, ease-out) both;
    }
    .sheet {
      position:relative; width:100%; max-width:500px;
      max-height:100%; display:flex; flex-direction:column; min-height:0;
      background:var(--surface); border-radius:var(--radius-xl) var(--radius-xl) 0 0;
      padding:var(--space-5); padding-bottom:calc(var(--space-5) + var(--safe-bottom));
      box-shadow:0 -4px 20px rgba(0,0,0,0.12);
      animation:slide-up .26s var(--ease-out, ease-out) both;
    }
    @keyframes slide-up { from { transform:translateY(8%); opacity:.6; } to { transform:none; opacity:1; } }
    /* Sheet header: action buttons live at the TOP so they're always visible,
       even when the bottom of the sheet is clipped by the Telegram tab bar or
       a partially-expanded mini-app viewport. iOS form-sheet pattern. */
    .sheet-head { display:flex; align-items:center; gap:var(--space-2); margin-bottom:var(--space-3); flex-shrink:0; }
    .sheet-head__title { flex:1; min-width:0; text-align:center; font-size:17px; font-weight:600; margin:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
    .sheet-head__btn { flex-shrink:0; min-width:64px; background:none; border:none; font-family:var(--font-app); font-size:15px; color:var(--text-muted); cursor:pointer; padding:6px 2px; text-align:left; }
    .sheet-head__btn--save { color:var(--accent); font-weight:700; text-align:right; }
    .sheet-head__btn--spacer { visibility:hidden; }
    .sheet-head__btn:disabled { opacity:.45; }
    /* Scrollable form area inside a sheet; the action buttons below stay pinned. */
    .sheet-body { flex:0 1 auto; overflow-y:auto; min-height:0; }
    .modal-handle { width:36px; height:4px; border-radius:99px; background:var(--hairline); margin:-6px auto var(--space-3); flex-shrink:0; }
    .txn-list { overflow-y:auto; flex:1; min-height:0; margin:0 calc(-1 * var(--space-2)); }
    .txn { display:flex; align-items:center; gap:var(--space-3); padding:var(--space-3) var(--space-2); }
    .txn__chip { width:38px; height:38px; border-radius:11px; flex-shrink:0; display:inline-flex; align-items:center; justify-content:center; }
    .txn__chip svg { width:19px; height:19px; display:block; }
    .txn__chip--income { background:var(--success-soft); color:var(--success); }
    .txn__chip--expense { background:var(--danger-soft); color:var(--danger); }
    .txn__l { flex:1; min-width:0; display:flex; flex-direction:column; gap:2px; }
    .txn__cat { font-size:14px; font-weight:500; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
    .txn__date { font-size:12px; color:var(--text-muted); }
    .txn__amt { font-size:14px; font-weight:600; font-variant-numeric:tabular-nums; flex-shrink:0; }
    .txn__amt--in { color:var(--success); }
    .txn__amt--out { color:var(--danger); }
    .detail-empty { display:flex; flex-direction:column; align-items:center; gap:var(--space-2); padding:var(--space-6) 0; color:var(--text-muted); text-align:center; font-size:14px; }
    .modal-close { margin-top:var(--space-4); flex-shrink:0; }

    .modal-backdrop { position:fixed; inset:0; background:rgba(0,0,0,0.5); z-index:1000; }
    .modal { position:fixed; bottom:0; left:50%; transform:translateX(-50%); width:100%; max-width:500px; background:var(--surface); border-radius:var(--radius-xl) var(--radius-xl) 0 0; padding:var(--space-5); padding-bottom:calc(var(--space-5) + var(--safe-bottom)); z-index:1001; box-shadow:0 -4px 20px rgba(0,0,0,0.12); }
    .modal-title { font-size:18px; font-weight:600; margin-bottom:var(--space-4); text-align:center; }
    .form-group { margin-bottom:var(--space-3); }
    .form-group label { display:block; font-size:12.5px; color:var(--text-muted); margin-bottom:var(--space-2); }
    .input-with-cur { display:flex; gap:var(--space-2); }
    .cur-select { width:84px; flex-shrink:0; }
    .icon-picker { display:grid; grid-template-columns:repeat(auto-fill, minmax(48px, 1fr)); gap:var(--space-2); }
    .icon-opt { width:100%; aspect-ratio:1; height:auto; min-height:48px; border-radius:12px; border:1px solid var(--hairline); background:var(--surface); color:var(--text-muted); display:flex; align-items:center; justify-content:center; cursor:pointer; }
    .icon-opt--on { border-color:var(--accent); color:var(--accent); background:var(--accent-soft); }
    .err { color:var(--danger); font-size:13px; margin:0 0 var(--space-2); }
    .modal-actions { display:flex; gap:var(--space-3); margin-top:var(--space-4); flex-shrink:0; }
    .modal-actions .btn { flex:1; }
  `],
})
export class WalletsComponent implements OnInit {
  private api = inject(ApiService);
  private tg = inject(TelegramService);
  private sanitizer = inject(DomSanitizer);
  private auth = inject(AuthService);
  protected prefs = inject(PrefsService);

  protected wallets = signal<WalletDto[]>([]);
  protected loading = signal(true);
  protected busy = signal(false);
  protected err = signal<string | null>(null);

  protected showNew = signal(false);
  protected showTransfer = signal(false);
  protected showShare = signal(false);
  protected showDetail = signal(false);

  // Wallet detail (tap a wallet → its transactions)
  protected detailWallet = signal<WalletDto | null>(null);
  protected detailTxns = signal<TransactionDto[]>([]);
  protected detailLoading = signal(false);

  // Total balance across all wallets, summed per currency.
  protected netWorth = computed<Money[]>(() => {
    const totals = new Map<string, number>();
    for (const w of this.wallets())
      for (const b of w.balances)
        totals.set(b.currency, (totals.get(b.currency) ?? 0) + b.amountMinor);
    return [...totals.entries()]
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([currency, amountMinor]) => ({ amountMinor, currency } as Money));
  });

  // Display currency (shared with Home) + USD→KHR rate, so every balance shows
  // as ONE combined number instead of a confusing "497,200៛  $-20.95" pair.
  protected currency = this.prefs.currency;
  private rate = computed(() => this.auth.user()?.usdToKhrRate || 4100);
  protected rateText = computed(() => Math.round(this.rate()).toLocaleString('en-US'));

  /** Combine a set of per-currency balances into one currency's minor units. */
  private combine(balances: Money[], cur: Currency): number {
    const r = this.rate();
    let total = 0;
    for (const b of balances) {
      if (b.currency === cur) total += b.amountMinor;
      else if (cur === 'KHR' && b.currency === 'USD') total += Math.round((b.amountMinor * r) / 100);
      else if (cur === 'USD' && b.currency === 'KHR') total += Math.round((b.amountMinor / r) * 100);
    }
    return Math.round(total);
  }
  protected netWorthCombined = computed(() => this.combine(this.netWorth(), this.currency()));
  protected netWorthAlt = computed(() => this.combine(this.netWorth(), this.currency() === 'KHR' ? 'USD' : 'KHR'));
  protected walletTotal(w: WalletDto): number { return this.combine(w.balances, this.currency()); }
  protected fmtM = (minor: number, cur: Currency) => formatMinor(minor, cur);

  protected readonly iconKeys = Object.keys(WALLET_ICONS);
  protected fName = '';
  protected fIcon = 'cash';
  protected fOpening: number | null = null;
  protected fCurrency: Currency = 'KHR';
  protected editId = signal<number | null>(null);

  protected tFrom: number | null = null;
  protected tTo: number | null = null;
  protected tAmount = 0;
  protected tCurrency: Currency = 'KHR';

  protected sWalletId: number | null = null;
  protected sUsername = '';

  ngOnInit(): void { this.load(); }

  // Lock background scrolling while any sheet is open. A scrolled <body> can
  // offset position:fixed overlays in the Telegram / iOS webview, which would
  // push the sheet (and its action buttons) out of view.
  private readonly _scrollLock = effect(() => {
    const open = this.showNew() || this.showTransfer() || this.showShare() || this.showDetail();
    document.body.style.overflow = open ? 'hidden' : '';
  });

  private load(): void {
    this.loading.set(true);
    this.api.listWallets().subscribe({
      next: (w) => { this.wallets.set(w); this.loading.set(false); },
      error: () => this.loading.set(false),
    });
  }

  protected fmt = (m: Money) => formatMinor(m.amountMinor, m.currency);
  icon(key: string): SafeHtml {
    return this.sanitizer.bypassSecurityTrustHtml(WALLET_ICONS[key] ?? WALLET_ICONS['wallet']);
  }
  txnIcon(t: TransactionDto): SafeHtml {
    return this.sanitizer.bypassSecurityTrustHtml(categoryIconSvg(t.categoryNameKh, t.type));
  }

  openNew(): void {
    this.editId.set(null);
    this.fName = '';
    this.fIcon = 'cash';
    this.fOpening = null;
    this.fCurrency = 'KHR';
    this.err.set(null);
    this.showNew.set(true);
  }

  openEdit(w: WalletDto): void {
    this.editId.set(w.id);
    this.fName = w.name;
    this.fIcon = this.iconKeys.includes(w.icon) ? w.icon : 'wallet';
    this.fOpening = null;
    this.fCurrency = 'KHR';
    this.err.set(null);
    this.showNew.set(true);
  }

  save(): void {
    if (!this.fName.trim()) { this.err.set('សូមបញ្ចូលឈ្មោះ'); return; }
    this.busy.set(true);

    const id = this.editId();
    if (id != null) {
      this.api.updateWallet(id, { name: this.fName.trim(), icon: this.fIcon }).subscribe({
        next: () => { this.busy.set(false); this.showNew.set(false); this.tg.haptic(); this.load(); },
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
      next: () => { this.busy.set(false); this.showNew.set(false); this.tg.haptic(); this.load(); },
      error: (e) => { this.busy.set(false); this.err.set(e?.error?.error || 'រក្សាទុកមិនបាន'); },
    });
  }

  openTransfer(): void {
    const ws = this.wallets();
    this.tFrom = ws[0]?.id ?? null;
    this.tTo = ws[1]?.id ?? null;
    this.tAmount = 0;
    this.tCurrency = 'KHR';
    this.err.set(null);
    this.showTransfer.set(true);
  }

  transfer(): void {
    if (this.tFrom == null || this.tTo == null) return;
    if (Number(this.tFrom) === Number(this.tTo)) { this.err.set('សូមជ្រើសកាបូបពីរផ្សេងគ្នា'); return; }
    if (this.tAmount <= 0) { this.err.set('សូមបញ្ចូលចំនួន'); return; }
    this.busy.set(true);
    this.api.createTransfer({
      fromWalletId: Number(this.tFrom),
      toWalletId: Number(this.tTo),
      amountMinor: toMinor(this.tAmount, this.tCurrency),
      currency: this.tCurrency,
    }).subscribe({
      next: () => { this.busy.set(false); this.showTransfer.set(false); this.tg.haptic(); this.load(); },
      error: (e) => { this.busy.set(false); this.err.set(e?.error?.error || 'ផ្ទេរមិនបាន'); },
    });
  }

  openDetail(w: WalletDto): void {
    this.detailWallet.set(w);
    this.detailTxns.set([]);
    this.detailLoading.set(true);
    this.showDetail.set(true);
    this.api.walletTransactions(w.id).subscribe({
      next: (txns) => { this.detailTxns.set(txns); this.detailLoading.set(false); },
      error: () => this.detailLoading.set(false),
    });
  }

  openShare(w: WalletDto): void {
    this.sWalletId = w.id;
    this.sUsername = '';
    this.err.set(null);
    this.showShare.set(true);
  }

  share(): void {
    if (!this.sWalletId || !this.sUsername.trim()) {
      this.err.set('សូមបញ្ចូលឈ្មោះអ្នកប្រើប្រាស់ Telegram');
      return;
    }
    this.busy.set(true);
    this.api.shareWallet(this.sWalletId, this.sUsername.trim()).subscribe({
      next: () => {
        this.busy.set(false);
        this.showShare.set(false);
        this.tg.haptic();
      },
      error: (e) => {
        this.busy.set(false);
        this.err.set(e?.error?.error || 'មិនអាចចែករំលែកបានទេ');
      }
    });
  }

  async remove(w: WalletDto): Promise<void> {
    if (!(await this.tg.confirm(`លុបកាបូប "${w.name}"? ប្រតិបត្តិការនឹងលែងភ្ជាប់នឹងកាបូបនេះ។`))) return;
    this.api.deleteWallet(w.id).subscribe(() => this.load());
  }
}
