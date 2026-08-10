import { Component, OnDestroy, OnInit, computed, inject, signal, ChangeDetectionStrategy } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';
import { ApiService } from '../../core/api.service';
import { TelegramService } from '../../core/telegram.service';
import { CategoryDto, Currency, TransactionDto, TxType, WalletDto } from '../../core/models';
import { formatMinor, formatMoney } from '../../core/money';
import { categoryIconSvg } from '../../core/category-icon';
import { financeDateKey, financeMonthKey } from '../../core/finance-date';

type TypeFilter = 'All' | TxType;
type DatePreset = 'month' | 'last7' | 'custom';
interface PendingDeletion {
  transaction: TransactionDto;
  index: number;
  month: string;
}

@Component({
  selector: 'app-history',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, DatePipe],
  template: `
    <div class="app-bar">
      <span class="app-bar__title">ប្រវត្តិ</span>
    </div>

    <section class="date-card" aria-label="ជ្រើសរើសកាលបរិច្ឆេទ">
      <div class="month">
      <button class="month__nav" type="button" (click)="shiftMonth(-1)" aria-label="ទៅខែមុន">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" width="18" height="18"><polyline points="15 18 9 12 15 6"/></svg>
      </button>
      <div class="month__label">
        <span>កាលបរិច្ឆេទ</span>
        <strong>{{ monthDate() | date:'MMMM yyyy' }}</strong>
      </div>
      <button class="month__nav" type="button" (click)="shiftMonth(1)" [disabled]="atCurrentMonth()" aria-label="ទៅខែបន្ទាប់">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" width="18" height="18"><polyline points="9 18 15 12 9 6"/></svg>
      </button>
      </div>

      <div class="date-presets" role="group" aria-label="តម្រងកាលបរិច្ឆេទរហ័ស">
        <button type="button" [class.date-presets__on]="datePreset() === 'month'" (click)="setDatePreset('month')">ពេញខែ</button>
        <button type="button" [class.date-presets__on]="datePreset() === 'last7'" (click)="setDatePreset('last7')">៧ ថ្ងៃ</button>
        <button type="button" [class.date-presets__on]="datePreset() === 'custom'" (click)="setDatePreset('custom')">ជ្រើសថ្ងៃ</button>
      </div>

      @if (datePreset() === 'custom') {
        <div class="date-range">
          <label>
            <span>ចាប់ពី</span>
            <input type="date" [ngModel]="dateFrom()" (ngModelChange)="setDateFrom($event)"
              [min]="monthMin()" [max]="dateTo() || monthMax()" />
          </label>
          <label>
            <span>ដល់</span>
            <input type="date" [ngModel]="dateTo()" (ngModelChange)="setDateTo($event)"
              [min]="dateFrom() || monthMin()" [max]="monthMax()" />
          </label>
        </div>
      }
    </section>

    <div class="filter-tools">
      <label class="search-box">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" width="19" height="19" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/></svg>
        <input [ngModel]="query()" (ngModelChange)="query.set($event)" placeholder="ស្វែងរកប្រតិបត្តិការ" aria-label="ស្វែងរកប្រតិបត្តិការ" />
      </label>
      <button class="filter-button" type="button" (click)="filtersOpen.update((open) => !open)" [attr.aria-expanded]="filtersOpen()">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" width="19" height="19" aria-hidden="true"><path d="M4 7h10M18 7h2M4 17h2M10 17h10"/><circle cx="16" cy="7" r="2"/><circle cx="8" cy="17" r="2"/></svg>
        <span>តម្រង</span>
        @if (activeFilterCount()) { <span class="filter-button__count">{{ activeFilterCount() }}</span> }
      </button>
    </div>

    @if (filtersOpen()) {
      <section class="filter-panel" aria-label="តម្រងប្រតិបត្តិការ">
        <div class="filter-panel__head">
          <strong>តម្រង</strong>
          @if (activeFilterCount()) { <button type="button" (click)="resetFilters()">កំណត់ឡើងវិញ</button> }
        </div>
        <span class="filter-label">ប្រភេទ</span>
        <div class="seg">
          <button class="seg__b" [class.seg__b--on]="typeFilter() === 'All'" (click)="typeFilter.set('All')">ទាំងអស់</button>
          <button class="seg__b" [class.seg__b--income]="typeFilter() === 'Income'" (click)="typeFilter.set('Income')">ចំណូល</button>
          <button class="seg__b" [class.seg__b--expense]="typeFilter() === 'Expense'" (click)="typeFilter.set('Expense')">ចំណាយ</button>
        </div>

        <span class="filter-label">រូបិយប័ណ្ណ</span>
        <div class="seg" aria-label="តម្រងរូបិយប័ណ្ណ">
          <button class="seg__b" [class.seg__b--on]="currencyFilter() === 'ALL'" (click)="currencyFilter.set('ALL')">ទាំងអស់</button>
          <button class="seg__b" [class.seg__b--on]="currencyFilter() === 'KHR'" (click)="currencyFilter.set('KHR')">KHR</button>
          <button class="seg__b" [class.seg__b--on]="currencyFilter() === 'USD'" (click)="currencyFilter.set('USD')">USD</button>
        </div>

        <span class="filter-label">ប្រភេទចំណាត់ថ្នាក់</span>
        <div class="chips">
          <button class="chip" [class.chip--on]="categoryId() === null" (click)="categoryId.set(null)">ទាំងអស់</button>
          @for (c of usedCategories(); track c.id) {
            <button class="chip" [class.chip--on]="categoryId() === c.id" (click)="categoryId.set(c.id)">{{ c.nameKh }}</button>
          }
        </div>
        @if (wallets().length) {
          <span class="filter-label">កាបូប</span>
          <div class="chips" aria-label="តម្រងកាបូប">
            <button class="chip" [class.chip--on]="walletId() === null" (click)="walletId.set(null)">ទាំងអស់</button>
            @for (w of wallets(); track w.id) {
              <button class="chip" [class.chip--on]="walletId() === w.id" (click)="walletId.set(w.id)">{{ w.name }}</button>
            }
          </div>
        }
      </section>
    }

    @if (actionError()) {
      <div class="action-error" role="alert">{{ actionError() }}</div>
    }

    @if (loading()) {
      <p class="muted">កំពុងផ្ទុក…</p>
    } @else if (filtered().length === 0) {
      <div class="empty">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" width="40" height="40"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
        <p>គ្មានប្រតិបត្តិការ</p>
      </div>
    } @else {
      <div class="sumbar">
        <span>{{ filtered().length }} ប្រតិបត្តិការ</span>
        <span class="sumbar__totals">
          @for (s of totals(); track s.currency) {
            <span><span class="money money--income">+{{ fmt(s.income, s.currency) }}</span> <span class="money money--expense">−{{ fmt(s.expense, s.currency) }}</span></span>
          }
        </span>
      </div>
      <div class="list">
        @for (t of filtered(); track t.id) {
          <div class="swipe-row hairline-b">
            @if (canDelete(t)) {
              <button class="swipe-delete" type="button" (click)="remove(t)" [disabled]="deletingId() === t.id">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" width="20" height="20"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>
                <span>លុប</span>
              </button>
            }
            <article class="row" [class.row--dragging]="draggingId() === t.id" [style.transform]="rowTransform(t)"
              (pointerdown)="swipeStart($event, t)" (pointermove)="swipeMove($event, t)"
              (pointerup)="swipeEnd(t)" (pointercancel)="swipeCancel()">
              <button class="row__open" type="button" (click)="edit(t)" [disabled]="!canEdit(t)">
                <div class="row__chip row__chip--{{ t.type.toLowerCase() }}" [innerHTML]="getIcon(t)"></div>
                <div class="row__main">
                  <div class="row__cat">{{ transactionLabel(t) }}</div>
                  <div class="row__sub">
                    <span>{{ t.occurredAt | date:'d MMM' }}</span>
                    @if (t.note) { <span class="dot">·</span><span class="row__note">{{ t.note }}</span> }
                  </div>
                </div>
                <div class="money" [class.money--income]="t.type === 'Income'" [class.money--expense]="t.type === 'Expense'">
                  {{ t.type === 'Income' ? '+' : '−' }}{{ formatMoney(t.amount) }}
                </div>
              </button>
              @if (canManage(t)) {
                <button class="row__more" type="button" (click)="openActions($event, t)" aria-label="កែ ឬលុបប្រតិបត្តិការ" aria-haspopup="dialog">
                  <svg viewBox="0 0 24 24" fill="currentColor" width="20" height="20" aria-hidden="true"><circle cx="5" cy="12" r="1.7"/><circle cx="12" cy="12" r="1.7"/><circle cx="19" cy="12" r="1.7"/></svg>
                </button>
              }
            </article>
          </div>
        }
      </div>
    }

    @if (actionTarget(); as selected) {
      <div class="sheet-backdrop" (click)="closeActions()">
        <section class="action-sheet" role="dialog" aria-modal="true" aria-labelledby="transaction-actions-title" (click)="$event.stopPropagation()">
          <div class="action-sheet__group">
            <div class="action-sheet__head">
              <strong id="transaction-actions-title">{{ transactionLabel(selected) }}</strong>
              <span>{{ formatMoney(selected.amount) }} · {{ selected.occurredAt | date:'d MMM yyyy' }}</span>
            </div>
            @if (canEdit(selected)) {
              <button type="button" (click)="editFromActions(selected)">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" width="20" height="20" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>
                <span>កែប្រែ</span>
              </button>
            }
            @if (canDelete(selected)) {
              <button class="action-sheet__delete" type="button" (click)="requestDelete(selected)">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" width="20" height="20" aria-hidden="true"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>
                <span>លុបប្រតិបត្តិការ</span>
              </button>
            }
          </div>
          <button class="action-sheet__cancel" type="button" (click)="closeActions()">បោះបង់</button>
        </section>
      </div>
    }

    @if (deleteTarget(); as selected) {
      <div class="sheet-backdrop sheet-backdrop--center" (click)="cancelDelete()">
        <section class="delete-dialog" role="alertdialog" aria-modal="true" aria-labelledby="delete-title" aria-describedby="delete-copy" (click)="$event.stopPropagation()">
          <div class="delete-dialog__icon" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" width="24" height="24"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>
          </div>
          <h2 id="delete-title">លុបប្រតិបត្តិការ?</h2>
          <p id="delete-copy">{{ transactionLabel(selected) }} · {{ formatMoney(selected.amount) }}<br>{{ selected.occurredAt | date:'d MMMM yyyy' }}</p>
          <div class="delete-dialog__buttons">
            <button type="button" (click)="cancelDelete()" [disabled]="deletingId() !== null">បោះបង់</button>
            <button class="delete-dialog__confirm" type="button" (click)="confirmDelete(selected)" [disabled]="deletingId() !== null">
              {{ deletingId() === selected.id ? 'កំពុងលុប…' : 'លុប' }}
            </button>
          </div>
        </section>
      </div>
    }

    @if (pendingDelete(); as pending) {
      <div class="undo-toast" role="status" aria-live="polite">
        <span class="undo-toast__icon">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" width="19" height="19"><polyline points="9 14 4 9 9 4"/><path d="M4 9h9a7 7 0 0 1 7 7v1"/></svg>
        </span>
        <span class="undo-toast__copy">
          <strong>បានលុបប្រតិបត្តិការ</strong>
          <small>{{ transactionLabel(pending.transaction) }} · {{ formatMoney(pending.transaction.amount) }}</small>
        </span>
        <button type="button" (click)="undoDelete()">ត្រឡប់វិញ</button>
        <span class="undo-toast__progress" aria-hidden="true"></span>
      </div>
    }
  `,
  styles: [`
    :host { display:block; padding:var(--space-4); max-width:600px; margin:0 auto; width:100%; }

    .date-card {
      margin-bottom:var(--space-3); padding:10px; border:0.5px solid var(--hairline);
      border-radius:var(--radius-lg); background:var(--surface);
    }
    .month { display:flex; align-items:center; justify-content:space-between; min-height:48px; }
    .month__label { display:flex; flex-direction:column; align-items:center; line-height:1.35; }
    .month__label span { color:var(--text-muted); font-size:11px; font-weight:500; }
    .month__label strong { font-weight:600; font-size:16px; }
    .month__nav {
      display:flex; align-items:center; justify-content:center; width:44px; height:44px;
      border:none; background:transparent; color:var(--text); border-radius:50%; cursor:pointer;
    }
    .month__nav:active { background:var(--surface-2); }
    .month__nav:disabled { opacity:.3; cursor:not-allowed; }

    .date-presets {
      display:grid; grid-template-columns:repeat(3, 1fr); gap:3px; padding:3px;
      margin-top:6px; border-radius:10px; background:var(--surface-2);
    }
    .date-presets button {
      min-height:38px; padding:6px 8px; border:0; border-radius:8px; background:transparent;
      color:var(--text-muted); font:500 13px var(--font-app); cursor:pointer;
    }
    .date-presets .date-presets__on {
      background:var(--surface); color:var(--text); box-shadow:0 1px 3px rgba(0,0,0,.1);
    }
    .date-range {
      display:grid; grid-template-columns:repeat(2, minmax(0,1fr)); gap:8px;
      padding-top:10px; margin-top:10px; border-top:0.5px solid var(--hairline);
    }
    .date-range label { min-width:0; display:flex; flex-direction:column; gap:4px; color:var(--text-muted); font-size:11px; }
    .date-range input {
      width:100%; min-height:46px; padding:7px 9px; border:0.5px solid transparent;
      border-radius:10px; background:var(--surface-2); color:var(--text); font-size:16px;
    }
    .date-range input:focus { border-color:var(--accent); outline:0; }

    .filter-tools { display:flex; gap:8px; margin-bottom:var(--space-3); }
    .search-box {
      flex:1; min-width:0; min-height:48px; display:flex; align-items:center; gap:9px;
      padding:0 13px; border:0.5px solid var(--hairline); border-radius:14px;
      background:var(--surface); color:var(--text-muted);
    }
    .search-box input {
      flex:1; min-width:0; border:0; outline:0; background:transparent; color:var(--text);
      font:400 16px var(--font-app);
    }
    .search-box input::placeholder { color:var(--text-tertiary); }
    .filter-button {
      position:relative; flex:0 0 auto; min-width:48px; min-height:48px; display:flex;
      align-items:center; justify-content:center; gap:6px; padding:0 13px; border:0.5px solid var(--hairline);
      border-radius:14px; background:var(--surface); color:var(--text); font:500 13px var(--font-app); cursor:pointer;
    }
    .filter-button__count {
      min-width:19px; height:19px; display:inline-flex; align-items:center; justify-content:center;
      padding:0 5px; border-radius:999px; background:var(--accent); color:var(--accent-text); font-size:10px;
    }
    .filter-panel {
      padding:var(--space-4); margin:-2px 0 var(--space-3); border:0.5px solid var(--hairline);
      border-radius:var(--radius-lg); background:var(--surface); animation:slide-down .18s var(--ease-out) both;
    }
    .filter-panel__head { display:flex; align-items:center; justify-content:space-between; margin-bottom:10px; }
    .filter-panel__head strong { font-size:15px; }
    .filter-panel__head button { border:0; background:transparent; color:var(--accent); font:500 12px var(--font-app); cursor:pointer; }
    .filter-label { display:block; margin:12px 2px 5px; color:var(--text-muted); font-size:11px; font-weight:500; }

    .chips { display:flex; gap:var(--space-2); overflow-x:auto; padding:1px 0 2px; scrollbar-width:none; }
    .chips::-webkit-scrollbar { display:none; }
    .chip {
      flex:0 0 auto; min-height:38px; border:0.5px solid var(--hairline); background:var(--surface-2); color:var(--text-muted);
      padding:7px 13px; border-radius:999px; font-size:12.5px; font-weight:500; cursor:pointer;
      font-family:var(--font-app); white-space:nowrap; transition:all .15s;
    }
    .chip--on { background:var(--accent-soft); color:var(--accent); border-color:transparent; }

    .action-error { margin-bottom:var(--space-3); padding:10px 12px; border-radius:var(--radius-md); background:var(--danger-soft); color:var(--danger); font-size:12px; }
    .muted { color:var(--text-muted); font-size:14px; padding:var(--space-4) 0; text-align:center; }
    .sumbar { color:var(--text-muted); font-size:12px; margin:var(--space-2) 0; display:flex; flex-wrap:wrap; justify-content:space-between; gap:4px 12px; }
    .sumbar__totals { display:flex; flex-wrap:wrap; gap:4px 12px; }

    .list { background:var(--surface); border:0.5px solid var(--hairline); border-radius:var(--radius-lg); overflow:hidden; }
    .swipe-row { position:relative; overflow:hidden; background:var(--danger); }
    .swipe-row:last-child { border-bottom:0; }
    .swipe-delete {
      position:absolute; inset:0 0 0 auto; width:88px; display:flex; flex-direction:column;
      align-items:center; justify-content:center; gap:3px; border:0; background:var(--danger);
      color:#fff; font:500 12px var(--font-app); cursor:pointer;
    }
    .swipe-delete:disabled { opacity:.55; }
    .row {
      position:relative; z-index:1; display:flex; align-items:stretch; width:100%;
      background:var(--surface); touch-action:pan-y; transition:transform .18s ease;
    }
    .row--dragging { transition:none; }
    .row__open {
      flex:1; min-width:0; display:flex; align-items:center; gap:var(--space-3);
      padding:13px 8px 13px var(--space-4); border:0; background:transparent;
      color:var(--text); text-align:left; cursor:pointer; font-family:var(--font-app); transition:background .1s;
    }
    .row__open:disabled { cursor:default; opacity:1; }
    .row__open:active { background:var(--bg); }
    .row__more {
      align-self:center; width:44px; height:44px; flex:0 0 44px; margin-right:4px;
      display:flex; align-items:center; justify-content:center; border:0; border-radius:50%;
      background:transparent; color:var(--text-muted); cursor:pointer;
    }
    .row__more:active { background:var(--surface-2); color:var(--text); }
    .row__chip {
      width:40px; height:40px; border-radius:12px; flex-shrink:0;
      display:inline-flex; align-items:center; justify-content:center;
    }
    .row__chip svg { width:20px; height:20px; display:block; }
    .row__chip--income { background:var(--success-soft); color:var(--success); }
    .row__chip--expense { background:var(--danger-soft); color:var(--danger); }
    .row__main { flex:1; min-width:0; display:flex; flex-direction:column; justify-content:center; gap:2px; }
    .row__cat { font-weight:500; font-size:14px; line-height:1.4; }
    .row__sub { color:var(--text-muted); font-size:12px; display:flex; align-items:center; gap:4px; }
    .row__note { overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
    .dot { opacity:.4; }

    .sheet-backdrop {
      position:fixed; inset:0; z-index:120; width:100%; height:var(--tg-viewport, 100dvh);
      display:flex; align-items:flex-end; justify-content:center; padding:12px 12px calc(12px + var(--safe-bottom));
      background:rgba(0,0,0,.28); animation:fade-in .16s ease both;
    }
    .action-sheet { width:min(100%, 520px); animation:sheet-up .22s var(--ease-out) both; }
    .action-sheet__group, .action-sheet__cancel {
      width:100%; border:0; border-radius:14px; background:var(--surface); overflow:hidden;
    }
    .action-sheet__head { padding:13px 16px 11px; text-align:center; border-bottom:0.5px solid var(--hairline); }
    .action-sheet__head strong, .action-sheet__head span { display:block; }
    .action-sheet__head strong { font-size:13px; font-weight:600; }
    .action-sheet__head span { margin-top:1px; color:var(--text-muted); font-size:11.5px; }
    .action-sheet__group > button {
      width:100%; min-height:56px; display:flex; align-items:center; justify-content:center; gap:9px;
      border:0; border-bottom:0.5px solid var(--hairline); background:transparent;
      color:var(--accent); font:500 16px var(--font-app); cursor:pointer;
    }
    .action-sheet__group > button:last-child { border-bottom:0; }
    .action-sheet__group .action-sheet__delete { color:var(--danger); }
    .action-sheet__cancel {
      min-height:56px; margin-top:8px; color:var(--accent); font:600 16px var(--font-app); cursor:pointer;
    }
    .sheet-backdrop--center { align-items:center; padding:var(--space-4); }
    .delete-dialog {
      width:min(100%, 320px); padding:22px 18px 16px; border-radius:18px;
      background:var(--surface); text-align:center; animation:dialog-pop .2s var(--ease-out) both;
    }
    .delete-dialog__icon {
      width:48px; height:48px; margin:0 auto 10px; display:flex; align-items:center; justify-content:center;
      border-radius:50%; background:var(--danger-soft); color:var(--danger);
    }
    .delete-dialog h2 { font-size:18px; }
    .delete-dialog p { margin:6px 0 18px; color:var(--text-muted); font-size:12.5px; line-height:1.65; }
    .delete-dialog__buttons { display:grid; grid-template-columns:1fr 1fr; gap:8px; }
    .delete-dialog__buttons button {
      min-height:46px; border:0; border-radius:11px; background:var(--surface-2);
      color:var(--text); font:600 14px var(--font-app); cursor:pointer;
    }
    .delete-dialog__buttons .delete-dialog__confirm { background:var(--danger); color:#fff; }
    .delete-dialog__buttons button:disabled { opacity:.55; cursor:wait; }
    .undo-toast {
      position:fixed; z-index:115; left:50%; bottom:calc(104px + var(--safe-bottom));
      width:min(calc(100% - 32px), 460px); min-height:60px; display:flex; align-items:center; gap:10px;
      padding:9px 10px 9px 12px; border:0.5px solid var(--hairline); border-radius:16px;
      background:var(--text); color:var(--surface); box-shadow:0 6px 20px rgba(0,0,0,.2);
      transform:translateX(-50%); overflow:hidden; animation:toast-in .2s var(--ease-out) both;
    }
    .undo-toast__icon { width:34px; height:34px; display:flex; align-items:center; justify-content:center; flex-shrink:0; border-radius:10px; background:rgba(255,255,255,.12); color:#fff; }
    .undo-toast__copy { min-width:0; display:flex; flex:1; flex-direction:column; }
    .undo-toast__copy strong { font-size:12px; font-weight:600; }
    .undo-toast__copy small { overflow:hidden; text-overflow:ellipsis; white-space:nowrap; color:rgba(255,255,255,.68); font-size:10.5px; line-height:1.5; }
    .undo-toast > button { min-height:38px; padding:0 10px; flex-shrink:0; border:0; border-radius:10px; background:rgba(255,255,255,.14); color:#fff; font:600 11.5px var(--font-app); cursor:pointer; }
    .undo-toast__progress { position:absolute; left:0; right:0; bottom:0; height:2px; background:var(--accent); transform-origin:left; animation:undo-countdown 5s linear forwards; }
    @keyframes sheet-up { from { opacity:0; transform:translateY(24px); } to { opacity:1; transform:none; } }
    @keyframes dialog-pop { from { opacity:0; transform:scale(.96); } to { opacity:1; transform:none; } }
    @keyframes toast-in { from { opacity:0; transform:translate(-50%, 12px); } to { opacity:1; transform:translate(-50%, 0); } }
    @keyframes undo-countdown { from { transform:scaleX(1); } to { transform:scaleX(0); } }
    @media (min-width:768px) { .undo-toast { bottom:var(--space-5); } }
    @media (max-width:420px) {
      .row__open { gap:8px; padding-left:12px; }
      .row__chip { width:36px; height:36px; }
      .filter-button > span:not(.filter-button__count) { display:none; }
      .filter-button { padding:0; width:48px; }
    }
  `],
})
export class HistoryComponent implements OnInit, OnDestroy {
  private api = inject(ApiService);
  private router = inject(Router);
  private sanitizer = inject(DomSanitizer);
  private tg = inject(TelegramService);
  protected formatMoney = formatMoney;

  protected monthDate = signal<Date>(new Date());
  protected typeFilter = signal<TypeFilter>('All');
  protected categoryId = signal<number | null>(null);
  protected currencyFilter = signal<'ALL' | Currency>('ALL');
  protected query = signal('');
  protected loading = signal(true);
  protected txs = signal<TransactionDto[]>([]);
  protected wallets = signal<WalletDto[]>([]);
  protected walletId = signal<number | null>(null);
  protected datePreset = signal<DatePreset>('month');
  protected dateFrom = signal('');
  protected dateTo = signal('');
  protected filtersOpen = signal(false);
  protected deletingId = signal<number | null>(null);
  protected actionError = signal<string | null>(null);
  protected actionTarget = signal<TransactionDto | null>(null);
  protected deleteTarget = signal<TransactionDto | null>(null);
  protected pendingDelete = signal<PendingDeletion | null>(null);
  protected revealedId = signal<number | null>(null);
  protected draggingId = signal<number | null>(null);
  private dragOffset = signal(0);
  private swipeStartX = 0;
  private swipeStartY = 0;
  private swipeBase = 0;
  private swipeHorizontal = false;
  private deleteTimer: ReturnType<typeof setTimeout> | null = null;

  private monthStr = computed(() => financeMonthKey(this.monthDate()));
  protected monthMin = computed(() => `${this.monthStr()}-01`);
  protected monthMax = computed(() => {
    const [year, month] = this.monthStr().split('-').map(Number);
    const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
    return `${this.monthStr()}-${String(lastDay).padStart(2, '0')}`;
  });

  protected atCurrentMonth = computed(() => this.monthStr() >= financeMonthKey());
  protected activeFilterCount = computed(() =>
    (this.datePreset() === 'month' ? 0 : 1)
    + (this.typeFilter() === 'All' ? 0 : 1)
    + (this.currencyFilter() === 'ALL' ? 0 : 1)
    + (this.categoryId() === null ? 0 : 1)
    + (this.walletId() === null ? 0 : 1));

  protected usedCategories = computed<CategoryDto[]>(() => {
    const seen = new Map<number, CategoryDto>();
    for (const t of this.txs()) {
      if (t.categoryId != null && !seen.has(t.categoryId)) {
        seen.set(t.categoryId, {
          id: t.categoryId, nameKh: t.categoryNameKh || '', nameEn: t.categoryNameEn || '', type: t.type,
        });
      }
    }
    return [...seen.values()];
  });

  protected filtered = computed(() => {
    const tf = this.typeFilter();
    const cat = this.categoryId();
    const cur = this.currencyFilter();
    const walletId = this.walletId();
    const dateFrom = this.dateFrom();
    const dateTo = this.dateTo();
    const q = this.query().trim().toLowerCase();
    return this.txs().filter((t) => {
      if (tf !== 'All' && t.type !== tf) return false;
      if (cat !== null && t.categoryId !== cat) return false;
      if (cur !== 'ALL' && t.amount.currency !== cur) return false;
      if (walletId !== null && t.walletId !== walletId) return false;
      const transactionDate = financeDateKey(new Date(t.occurredAt));
      if (dateFrom && transactionDate < dateFrom) return false;
      if (dateTo && transactionDate > dateTo) return false;
      if (q
          && !(t.note || '').toLowerCase().includes(q)
          && !(t.categoryNameKh || '').toLowerCase().includes(q)
          && !(t.categoryNameEn || '').toLowerCase().includes(q)) return false;
      return true;
    });
  });

  protected totals = computed(() => (['KHR', 'USD'] as Currency[]).map((currency) => ({
    currency,
    income: this.filtered().filter((t) => t.amount.currency === currency && t.type === 'Income').reduce((s, t) => s + t.amount.amountMinor, 0),
    expense: this.filtered().filter((t) => t.amount.currency === currency && t.type === 'Expense').reduce((s, t) => s + t.amount.amountMinor, 0),
  })).filter((s) => s.income !== 0 || s.expense !== 0));
  protected fmt = (minor: number, currency: Currency) => formatMinor(minor, currency);

  ngOnInit(): void {
    this.load();
    this.api.listWallets().subscribe({ next: (wallets) => this.wallets.set(wallets), error: () => {} });
  }

  ngOnDestroy(): void {
    this.commitPendingDelete();
  }

  private load(): void {
    this.loading.set(true);
    this.api.listTransactions(this.monthStr()).subscribe({
      next: (t) => {
        this.txs.set(t);
        this.loading.set(false);
      },
      error: () => this.loading.set(false),
    });
  }

  shiftMonth(delta: number): void {
    if (delta > 0 && this.atCurrentMonth()) return;
    this.commitPendingDelete();
    const d = new Date(this.monthDate());
    d.setMonth(d.getMonth() + delta);
    this.monthDate.set(d);
    this.categoryId.set(null);
    this.clearDates();
    this.load();
  }

  setDateFrom(value: string): void {
    this.datePreset.set('custom');
    this.dateFrom.set(value || '');
    if (value && this.dateTo() && value > this.dateTo()) this.dateTo.set(value);
  }

  setDateTo(value: string): void {
    this.datePreset.set('custom');
    this.dateTo.set(value || '');
    if (value && this.dateFrom() && value < this.dateFrom()) this.dateFrom.set(value);
  }

  clearDates(): void {
    this.datePreset.set('month');
    this.dateFrom.set('');
    this.dateTo.set('');
  }

  setDatePreset(preset: DatePreset): void {
    this.datePreset.set(preset);
    if (preset === 'month') {
      this.dateFrom.set('');
      this.dateTo.set('');
      return;
    }

    const end = this.atCurrentMonth() ? financeDateKey(new Date()) : this.monthMax();
    if (preset === 'custom') {
      if (!this.dateFrom()) this.dateFrom.set(this.monthMin());
      if (!this.dateTo()) this.dateTo.set(end);
      return;
    }

    const [year, month, day] = end.split('-').map(Number);
    const startDate = new Date(Date.UTC(year, month - 1, day));
    startDate.setUTCDate(startDate.getUTCDate() - 6);
    const start = financeDateKey(startDate);
    this.dateFrom.set(start < this.monthMin() ? this.monthMin() : start);
    this.dateTo.set(end);
  }

  resetFilters(): void {
    this.typeFilter.set('All');
    this.currencyFilter.set('ALL');
    this.categoryId.set(null);
    this.walletId.set(null);
    this.clearDates();
  }

  // bypassSecurityTrustHtml so Angular doesn't strip the inline SVG. Source is
  // hard-coded in category-icon.ts, never user input.
  getIcon(t: TransactionDto): SafeHtml {
    return this.sanitizer.bypassSecurityTrustHtml(categoryIconSvg(t.categoryNameKh, t.type));
  }

  protected canEdit(t: TransactionDto): boolean {
    return t.canEdit ?? (!t.isTransfer || t.sourceKind === 'OpeningBalance' || t.note === 'សមតុល្យដើម');
  }

  protected canDelete(t: TransactionDto): boolean {
    return t.canDelete ?? (!t.isTransfer || t.sourceKind === 'OpeningBalance' || t.note === 'សមតុល្យដើម');
  }

  protected canManage(t: TransactionDto): boolean { return this.canEdit(t) || this.canDelete(t); }

  protected transactionLabel(t: TransactionDto): string {
    if (t.sourceKind === 'OpeningBalance' || (t.isTransfer && t.note === 'សមតុល្យដើម')) return 'សមតុល្យដើម';
    if (t.isTransfer) return 'ផ្ទេរប្រាក់';
    return t.categoryNameKh || (t.type === 'Income' ? 'ចំណូល' : 'ចំណាយ');
  }

  protected rowTransform(t: TransactionDto): string {
    if (this.draggingId() === t.id) return `translateX(${this.dragOffset()}px)`;
    return this.revealedId() === t.id ? 'translateX(-88px)' : 'translateX(0)';
  }

  protected swipeStart(event: PointerEvent, t: TransactionDto): void {
    if (!this.canManage(t) || event.button !== 0) return;
    if ((event.target as HTMLElement).closest('.row__more')) return;
    this.draggingId.set(t.id);
    this.swipeStartX = event.clientX;
    this.swipeStartY = event.clientY;
    this.swipeBase = this.revealedId() === t.id ? -88 : 0;
    this.dragOffset.set(this.swipeBase);
    this.swipeHorizontal = false;
    (event.currentTarget as HTMLElement).setPointerCapture?.(event.pointerId);
  }

  protected swipeMove(event: PointerEvent, t: TransactionDto): void {
    if (this.draggingId() !== t.id) return;
    const dx = event.clientX - this.swipeStartX;
    const dy = event.clientY - this.swipeStartY;
    if (!this.swipeHorizontal && Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) {
      this.swipeCancel();
      return;
    }
    if (!this.swipeHorizontal && Math.abs(dx) > 8 && Math.abs(dx) > Math.abs(dy)) this.swipeHorizontal = true;
    if (!this.swipeHorizontal) return;
    event.preventDefault();
    this.dragOffset.set(Math.max(-88, Math.min(0, this.swipeBase + dx)));
  }

  protected swipeEnd(t: TransactionDto): void {
    if (this.draggingId() !== t.id) return;
    this.revealedId.set(this.dragOffset() <= -44 ? t.id : null);
    this.draggingId.set(null);
    this.dragOffset.set(0);
  }

  protected swipeCancel(): void {
    this.draggingId.set(null);
    this.dragOffset.set(0);
  }

  edit(t: TransactionDto): void {
    if (this.revealedId() === t.id) {
      this.revealedId.set(null);
      return;
    }
    if (this.canEdit(t)) this.router.navigate(['/edit', t.id]);
  }

  openActions(event: Event, t: TransactionDto): void {
    event.stopPropagation();
    this.swipeCancel();
    this.revealedId.set(null);
    this.actionTarget.set(t);
  }

  closeActions(): void {
    this.actionTarget.set(null);
  }

  editFromActions(t: TransactionDto): void {
    this.closeActions();
    this.edit(t);
  }

  remove(t: TransactionDto): void {
    this.requestDelete(t);
  }

  requestDelete(t: TransactionDto): void {
    if (!this.canDelete(t) || this.deletingId() !== null) return;
    this.commitPendingDelete();
    this.actionTarget.set(null);
    this.revealedId.set(null);
    this.deleteTarget.set(t);
  }

  cancelDelete(): void {
    if (this.deletingId() === null) this.deleteTarget.set(null);
  }

  confirmDelete(t: TransactionDto): void {
    if (!this.canDelete(t) || this.deletingId() !== null || this.deleteTarget()?.id !== t.id) return;
    this.actionError.set(null);
    const index = this.txs().findIndex((transaction) => transaction.id === t.id);
    if (index < 0) return;

    this.txs.update((transactions) => transactions.filter((item) => item.id !== t.id));
    this.revealedId.set(null);
    this.deleteTarget.set(null);
    this.pendingDelete.set({ transaction: t, index, month: this.monthStr() });
    this.tg.haptic();
    this.deleteTimer = setTimeout(() => this.commitPendingDelete(), 5000);
  }

  protected undoDelete(): void {
    const pending = this.pendingDelete();
    if (!pending) return;
    this.clearDeleteTimer();
    this.pendingDelete.set(null);
    if (pending.month === this.monthStr()) this.restorePendingRow(pending);
    this.tg.haptic();
  }

  private commitPendingDelete(): void {
    const pending = this.pendingDelete();
    if (!pending) return;
    this.clearDeleteTimer();
    this.pendingDelete.set(null);
    this.deletingId.set(pending.transaction.id);
    this.api.deleteTransaction(pending.transaction.id).subscribe({
      next: () => {
        this.deletingId.set(null);
      },
      error: (error) => {
        this.deletingId.set(null);
        if (pending.month === this.monthStr()) this.restorePendingRow(pending);
        this.actionError.set(error?.error?.error || `លុបមិនបាន (${error?.status ?? 0})`);
      },
    });
  }

  private restorePendingRow(pending: PendingDeletion): void {
    this.txs.update((transactions) => {
      if (transactions.some((item) => item.id === pending.transaction.id)) return transactions;
      const restored = [...transactions];
      restored.splice(Math.min(pending.index, restored.length), 0, pending.transaction);
      return restored;
    });
  }

  private clearDeleteTimer(): void {
    if (this.deleteTimer !== null) clearTimeout(this.deleteTimer);
    this.deleteTimer = null;
  }
}
