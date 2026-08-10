import { Component, OnInit, computed, inject, signal, ChangeDetectionStrategy } from '@angular/core';
import { Router } from '@angular/router';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';
import { ApiService } from '../../core/api.service';
import { AuthService } from '../../core/auth.service';
import { PrefsService } from '../../core/prefs.service';
import { TelegramService } from '../../core/telegram.service';
import { CurrencySummary, Currency, MonthlySummary, TransactionDto, NotificationDto, FinancialReportDto, TodaySummary, ProductDto } from '../../core/models';
import { formatMinor, formatMoney } from '../../core/money';
import { categoryIconSvg } from '../../core/category-icon';
import { financeDateKey, financeMonthKey } from '../../core/finance-date';

@Component({
  selector: 'app-home',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <header class="head">
      <div>
        <div class="head__hello">សួស្ដី</div>
        <div class="head__name">
          {{ auth.user()?.displayName || 'អ្នកប្រើ' }}
          @if (auth.user()?.level) {
            <span class="lvl-badge">LVL {{ auth.user()?.level }}</span>
          }
        </div>
        @if (streak() >= 2) {
          <div class="streak">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" width="13" height="13"><path d="M12 2c1 3 4 4 4 8a4 4 0 0 1-8 0c0-1 .5-2 1-2.5C9 9 9 6 12 2z"/><path d="M12 22a6 6 0 0 0 6-6c0-2-1.5-3.5-3-5 0 2-1 3-3 3.5"/></svg>
            កត់ត្រា {{ streak() }} ថ្ងៃជាប់គ្នា
          </div>
        }
      </div>
      <button class="icon-btn head__bell" type="button" (click)="toggleNotifications()" aria-label="ការជូនដំណឹង">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" width="20" height="20"><path d="M18 8A6 6 0 006 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 01-3.46 0"/></svg>
        @if (unreadCount() > 0) {
          <span class="bell-badge"></span>
        }
      </button>
    </header>

    <section class="bal card">
      <div class="bal__top">
        <div>
          <div class="bal__label">សាច់ប្រាក់សរុប</div>
          <div class="bal__caption">ចំណូល − ចំណាយ ទាំងអស់</div>
        </div>
        <div class="currency-tabs" role="group" aria-label="ជ្រើសរើសរូបិយប័ណ្ណ">
          @for (cur of currencies; track cur) {
            <button type="button" [class.currency-tabs__button--active]="overviewCurrency() === cur" (click)="selectOverviewCurrency(cur)">
              {{ cur === 'KHR' ? '៛ KHR' : '$ USD' }}
            </button>
          }
        </div>
      </div>
      @if (balanceLoading()) {
        <div class="bal__loading">
          <div class="skeleton bal__skeleton-amount"></div>
          <div class="skeleton bal__skeleton-flow"></div>
        </div>
      } @else if (balanceError()) {
        <div class="bal__error" role="alert">
          <span>មិនអាចទាញយកសមតុល្យបាន</span>
          <button type="button" (click)="loadFinancialReport()">ព្យាយាមម្ដងទៀត</button>
        </div>
      } @else {
        <div class="money bal__total" [class.money--expense]="cashFor(overviewCurrency()) < 0">
          {{ fmtCur(cashFor(overviewCurrency()), overviewCurrency()) }}
        </div>
        <div class="bal__flow" aria-label="ចំណូល និងចំណាយខែនេះ">
          <div>
            <span class="bal__flow-icon bal__flow-icon--income">↓</span>
            <span class="bal__flow-main"><small>ចំណូលខែនេះ</small><strong class="money money--income">+{{ fmtCur(summaryFor(overviewCurrency()).incomeMinor, overviewCurrency()) }}</strong></span>
          </div>
          <div>
            <span class="bal__flow-icon bal__flow-icon--expense">↑</span>
            <span class="bal__flow-main"><small>ចំណាយខែនេះ</small><strong class="money money--expense">−{{ fmtCur(summaryFor(overviewCurrency()).expenseMinor, overviewCurrency()) }}</strong></span>
          </div>
        </div>
        <button class="bal__networth" type="button" (click)="go('/report')">
          <span>
            <small>ទ្រព្យសម្បត្តិសុទ្ធ · រួមបញ្ចូលបំណុល</small>
            <strong class="money" [class.money--expense]="netWorthFor(overviewCurrency()) < 0">{{ fmtCur(netWorthFor(overviewCurrency()), overviewCurrency()) }}</strong>
          </span>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" width="15" height="15"><polyline points="9 18 15 12 9 6"/></svg>
        </button>
        <button class="bal__wallet-link" type="button" (click)="go('/wallets')">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" width="17" height="17"><path d="M21 12V7H5a2 2 0 010-4h14v4"/><path d="M3 5v14a2 2 0 002 2h18v-5"/><path d="M18 12a2 2 0 000 4h4v-4z"/></svg>
          មើលទីតាំងលុយក្នុងកាបូប
        </button>
      }
    </section>

    @if (prefs.featureVisible('cashflow') && projectedExpense() > 0) {
      <button class="forecast" type="button" (click)="go('/cashflow')">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" width="15" height="15"><path d="M23 6l-9.5 9.5-5-5L1 18"/><path d="M17 6h6v6"/></svg>
        <span>បើបន្តដូចសព្វថ្ងៃ ខែនេះអាចចាយប្រហែល <strong class="money money--expense">{{ fmt(projectedExpense()) }}</strong></span>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" width="14" height="14" class="forecast__chev"><polyline points="9 18 15 12 9 6"/></svg>
      </button>
    }

    <section class="quick" aria-label="សកម្មភាពរហ័ស">
      <button class="primary-action primary-action--expense" type="button" (click)="goAdd('Expense')">
        <span class="primary-action__icon">↑</span>
        <span><strong>កត់ចំណាយ</strong><small>ប្រាក់ចេញ</small></span>
      </button>
      <button class="primary-action primary-action--income" type="button" (click)="goAdd('Income')">
        <span class="primary-action__icon">↓</span>
        <span><strong>កត់ចំណូល</strong><small>ប្រាក់ចូល</small></span>
      </button>
      @if (prefs.featureVisible('khqr')) {
      <button class="qa" type="button" (click)="openKhqr()">
        <span class="qa__icon" aria-hidden="true">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" width="21" height="21"><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><path d="M14 14h3v3h-3z"/><path d="M21 14v.01M21 21v.01M17 21h4v-4"/></svg>
        </span>
        <span class="qa__label">ទទួលប្រាក់ QR</span>
      </button>
      }
      @if (prefs.featureVisible('scan')) {
      <button class="qa" type="button" (click)="go('/scan')">
        <span class="qa__icon" aria-hidden="true">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" width="21" height="21"><path d="M3 7V5a2 2 0 0 1 2-2h2"/><path d="M17 3h2a2 2 0 0 1 2 2v2"/><path d="M21 17v2a2 2 0 0 1-2 2h-2"/><path d="M7 21H5a2 2 0 0 1-2-2v-2"/><line x1="7" y1="12" x2="17" y2="12"/></svg>
        </span>
        <span class="qa__label">ស្កេនវិក្កយបត្រ</span>
      </button>
      }
    </section>

    @if (prefs.featureVisible('products') || prefs.featureVisible('goals') || prefs.featureVisible('budgets')) {
    <nav class="more-tools" aria-label="ឧបករណ៍ហិរញ្ញវត្ថុ">
      @if (prefs.featureVisible('products')) {
      <button type="button" (click)="go('/products')">ទំនិញ</button>
      }
      @if (prefs.featureVisible('goals')) {
      <button type="button" (click)="go('/goals')">គោលដៅ</button>
      }
      @if (prefs.featureVisible('budgets')) {
      <button type="button" (click)="go('/budgets')">ថវិកា</button>
      }
    </nav>
    }

    <!-- One-tap saved products: tap a tile to log the expense at its taught price -->
    @if (prefs.featureVisible('products') && products().length > 0) {
      <section class="prods">
        <div class="prods__head">
          <h2 class="prods__title">កត់ត្រារហ័ស</h2>
          <button class="prods__all" type="button" (click)="go('/products')">មើលទាំងអស់</button>
        </div>
        <div class="prods__row">
          @for (p of products(); track p.id) {
            <button class="prod" type="button" (click)="logProduct(p)" [disabled]="loggingId() !== null">
              @if (thumbs()[p.id]) {
                <img class="prod__img" [src]="thumbs()[p.id]" alt="">
              } @else {
                <span class="prod__img prod__img--ph">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" width="22" height="22"><path d="m7.5 4.27 9 5.15"/><path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z"/><path d="m3.3 7 8.7 5 8.7-5"/><path d="M12 22V12"/></svg>
                </span>
              }
              <span class="prod__name">{{ p.name }}</span>
              <span class="prod__price money">{{ fmtCur(p.priceMinor, p.currency === 'USD' ? 'USD' : 'KHR') }}</span>
              @if (loggedId() === p.id) {
                <span class="prod__done">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" width="26" height="26"><polyline points="20 6 9 17 4 12"/></svg>
                </span>
              }
            </button>
          }
        </div>
      </section>
    }

    <!-- Today's Spending Widget — tap to open the full transaction history. -->
    <section class="card today" (click)="go('/history')">
      <div class="today__head">
        <span class="today__lbl">ចំណាយថ្ងៃនេះ</span>
        <span class="today__count">
          {{ todaySummary()?.transactionCount || 0 }} ប្រតិបត្តិការ
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" width="13" height="13"><polyline points="9 18 15 12 9 6"/></svg>
        </span>
      </div>
      <div class="today__amounts">
        @for (cur of currencies; track cur) {
          <span class="money today__amt">{{ formatTodayAmount(todayFor(cur).totalSpentMinor, cur) }}</span>
        }
      </div>
      @if (dailyLimitMinor() !== null && todaySummary()) {
        <div class="limit">
          <div class="limit__track">
            <div class="limit__fill" [class.limit__fill--over]="limitOver()" [style.width.%]="limitPct()"></div>
          </div>
          <div class="limit__lbl" [class.limit__lbl--over]="limitOver()">
            @if (limitOver()) {
              លើសដែនកំណត់ {{ formatTodayAmount(todayKhrSpent() - dailyLimitMinor()!, 'KHR') }}
            } @else {
              នៅសល់ {{ formatTodayAmount(dailyLimitMinor()! - todayKhrSpent(), 'KHR') }} ក្នុងដែនកំណត់ថ្ងៃនេះ
            }
          </div>
        </div>
      }
      @if (todayCategories().length) {
        <div class="today__cats">
          @for (cat of todayCategories(); track cat.key) {
            <span class="today__chip">{{ cat.name }} {{ formatTodayAmount(cat.amountMinor, cat.currency) }}</span>
          }
        </div>
      }
    </section>

    <section class="recent">
      <div class="recent__head">
        <h2 class="recent__title">ប្រតិបត្តិការថ្មីៗ</h2>
      </div>
      @if (loading()) {
        <div class="list">
          @for (i of [1,2,3,4]; track i) {
            <div class="row"><div class="skeleton sk-chip"></div><div class="sk-lines"><div class="skeleton sk-l1"></div><div class="skeleton sk-l2"></div></div></div>
          }
        </div>
      } @else if (txs().length === 0) {
        <div class="empty">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" width="40" height="40"><rect x="4" y="3" width="16" height="18" rx="2"/><line x1="8" y1="9" x2="16" y2="9"/><line x1="8" y1="13" x2="13" y2="13"/></svg>
          <p>មិនទាន់មានប្រតិបត្តិការនៅឡើយ</p>
          <button class="btn btn--primary empty__cta" (click)="go('/add')">+ បន្ថែមប្រតិបត្តិការ</button>
        </div>
      } @else {
        <div class="list">
          @for (t of txs(); track t.id) {
            <button class="row hairline-b" (click)="edit(t)" [disabled]="!canEditTransaction(t)">
              <div class="row__chip row__chip--{{ t.type.toLowerCase() }}" [innerHTML]="getIcon(t)"></div>
              <div class="row__main">
                <div class="row__cat">{{ transactionLabel(t) }}</div>
                @if (t.note) { <div class="row__note">{{ t.note }}</div> }
              </div>
              <div class="money" [class.money--income]="t.type === 'Income'" [class.money--expense]="t.type === 'Expense'">
                {{ t.type === 'Income' ? '+' : '−' }}{{ formatMoney(t.amount) }}
              </div>
            </button>
          }
        </div>
      }
    </section>

    @if (showNotifications()) {
      <div class="notif-panel">
        <div class="notif-panel__backdrop" (click)="toggleNotifications()"></div>
        <div class="notif-panel__content">
          <header class="notif-header">
            <h3 class="notif-header__title">ការជូនដំណឹង</h3>
            <button class="icon-btn notif-header__close" (click)="toggleNotifications()" aria-label="close">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" width="18" height="18"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
            </button>
          </header>
          
          <div class="notif-list">
            @if (notifications().length === 0) {
              <div class="notif-empty">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" width="36" height="36"><path d="M18 8A6 6 0 006 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 01-3.46 0"/></svg>
                <p>គ្មានការជូនដំណឹងថ្មីៗទេ</p>
              </div>
            } @else {
              @for (n of notifications(); track n.id) {
                <div class="notif-item" [class.notif-item--unread]="!n.isRead" (click)="clickNotification(n)">
                  <div class="notif-item__dot"></div>
                  <div class="notif-item__main">
                    <div class="notif-item__title">{{ n.title }}</div>
                    <div class="notif-item__message">{{ n.message }}</div>
                    <div class="notif-item__time">{{ formatTimeago(n.createdAt) }}</div>
                  </div>
                  @if (!n.isRead) {
                    <button class="notif-item__read" (click)="markRead($event, n)" aria-label="mark read">
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" width="14" height="14"><polyline points="20 6 9 17 4 12"/></svg>
                    </button>
                  }
                </div>
              }
            }
          </div>
        </div>
      </div>
    }

  `,
  styles: [`
    :host { display:block; padding:var(--space-4); position: relative; min-height: var(--app-height); }

    /* Responsive Grid for Desktop */
    @media (min-width: 768px) {
      :host {
        display: grid;
        grid-template-columns: 340px 1fr;
        gap: var(--space-5);
        align-items: start;
        max-width: 900px;
        margin: 0 auto;
      }
      .head, .bal, .forecast, .quick, .more-tools, .prods, .today {
        grid-column: 1;
      }
      .recent {
        grid-column: 2;
        grid-row: 1 / span 5; /* stretch down */
      }
      /* Center modal on desktop instead of bottom sheet */
      .notif-panel {
        justify-content: center;
        align-items: center;
      }
      .notif-panel__content {
        border-radius: var(--radius-lg) !important;
        width: 420px;
        max-width: 90vw;
      }
    }

    /* Header */
    .head { display:flex; align-items:flex-start; justify-content:space-between; margin-bottom:var(--space-4); }
    .head__hello { color:var(--text-muted); font-size:12.5px; font-weight:400; letter-spacing:0.01em; }
    .head__name { font-size:20px; font-weight:600; line-height:1.3; }
    .streak { display:inline-flex; align-items:center; gap:4px; margin-top:5px; font-size:12px; font-weight:500; color:var(--warning); background:var(--warning-soft); padding:3px 9px; border-radius:99px; }
    .lvl-badge { font-size:11px; font-weight:500; color:var(--accent); background:var(--accent-soft); padding:2px 7px; border-radius:99px; margin-left:6px; }

    .head__bell { width:40px; height:40px; }

    /* One selected currency at a time prevents accidental KHR/USD mixing. */
    .bal { padding: var(--space-5); margin-bottom: var(--space-4); }
    .bal__top { display:flex; align-items:flex-start; justify-content:space-between; gap:var(--space-3); }
    .bal__label { font-size:13px; color:var(--text); font-weight:600; }
    .bal__caption { margin-top:1px; font-size:11px; color:var(--text-muted); }
    .currency-tabs { display:flex; padding:3px; border-radius:999px; background:var(--surface-2); flex-shrink:0; }
    .currency-tabs button { min-height:34px; padding:0 10px; border:0; border-radius:999px; background:transparent; color:var(--text-muted); font:500 11px var(--font-app); cursor:pointer; }
    .currency-tabs .currency-tabs__button--active { background:var(--surface); color:var(--text); box-shadow:0 1px 3px rgba(0,0,0,.08); }
    .bal__total { margin-top:var(--space-5); font-size:clamp(32px,10vw,43px); font-weight:600; color:var(--text); line-height:1.15; text-align:left; overflow-wrap:anywhere; white-space:normal; }
    .bal__flow { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:var(--space-2); margin-top:var(--space-5); }
    .bal__flow > div { min-width:0; display:flex; align-items:center; gap:8px; }
    .bal__flow-icon { width:30px; height:30px; display:flex; align-items:center; justify-content:center; border-radius:10px; flex-shrink:0; font-size:17px; }
    .bal__flow-icon--income { background:var(--success-soft); color:var(--success); }
    .bal__flow-icon--expense { background:var(--danger-soft); color:var(--danger); }
    .bal__flow-main { min-width:0; display:flex; flex-direction:column; }
    .bal__flow-main small { color:var(--text-muted); font-size:10.5px; line-height:1.4; }
    .bal__flow-main strong { overflow:hidden; text-overflow:ellipsis; font-size:12px; text-align:left; }
    .bal__networth { width:100%; display:flex; align-items:center; justify-content:space-between; gap:var(--space-2); margin-top:var(--space-4); padding:12px 0; border:0; border-top:0.5px solid var(--hairline); border-bottom:0.5px solid var(--hairline); background:transparent; color:var(--text); text-align:left; font-family:var(--font-app); cursor:pointer; }
    .bal__networth > span { min-width:0; display:flex; flex-direction:column; }
    .bal__networth small { color:var(--text-muted); font-size:10.5px; line-height:1.5; }
    .bal__networth strong { font-size:15px; text-align:left; }
    .bal__networth svg { color:var(--text-tertiary); flex-shrink:0; }
    .bal__wallet-link { width:100%; min-height:42px; display:flex; align-items:center; justify-content:center; gap:7px; margin-top:var(--space-3); border:0; border-radius:var(--radius-md); background:var(--accent-soft); color:var(--accent); font:600 12.5px var(--font-app); cursor:pointer; }
    .bal__loading { padding:var(--space-5) 0 var(--space-2); }
    .bal__skeleton-amount { width:58%; height:44px; }
    .bal__skeleton-flow { height:56px; margin-top:var(--space-5); }
    .bal__error { min-height:150px; display:flex; flex-direction:column; align-items:center; justify-content:center; gap:var(--space-2); color:var(--text-muted); font-size:12.5px; }
    .bal__error button { border:0; background:transparent; color:var(--accent); font:600 12.5px var(--font-app); cursor:pointer; }

    /* Run-rate forecast line */
    .forecast {
      margin: calc(var(--space-2) * -1) 0 var(--space-4);
      display: flex; align-items: center; gap: var(--space-2);
      font-size: 11.5px; color: var(--text-muted); line-height: 1.6;
      width: 100%; background: none; border: none; padding: 0 var(--space-2); text-align: left;
      cursor: pointer; font-family: var(--font-app);
    }
    .forecast:active { opacity: 0.7; }
    .forecast svg { color: var(--danger); flex-shrink: 0; }
    .forecast span { flex: 1; min-width: 0; }
    .forecast__chev { color: var(--text-muted) !important; }
    .forecast .money--expense { font-size: 12px; }

    .quick { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:var(--space-2); margin-bottom:var(--space-3); }
    .quick > :last-child:nth-child(odd) { grid-column:1 / -1; }
    .primary-action { min-height:64px; display:flex; align-items:center; gap:10px; padding:11px 13px; border:0.5px solid var(--hairline); border-radius:var(--radius-lg); background:var(--surface); color:var(--text); text-align:left; font-family:var(--font-app); cursor:pointer; }
    .primary-action__icon { width:36px; height:36px; display:flex; align-items:center; justify-content:center; border-radius:12px; flex-shrink:0; font-size:20px; }
    .primary-action--expense .primary-action__icon { background:var(--danger-soft); color:var(--danger); }
    .primary-action--income .primary-action__icon { background:var(--success-soft); color:var(--success); }
    .primary-action > span:last-child { min-width:0; display:flex; flex-direction:column; }
    .primary-action strong { font-size:13px; font-weight:600; }
    .primary-action small { color:var(--text-muted); font-size:10.5px; }
    .qa {
      display:flex; align-items:center; justify-content:flex-start; gap:10px;
      background: var(--surface);
      border: 0.5px solid var(--hairline);
      border-radius: var(--radius-lg);
      padding:11px 13px; min-height:58px; cursor:pointer;
      font-family:var(--font-app); color:var(--text);
      box-shadow: var(--shadow-sm);
      transition: transform .12s var(--ease-out), background .15s var(--ease-out);
    }
    .qa:active { transform:scale(0.96); background:var(--surface-2); }
    .qa__icon {
      width:36px; height:36px; border-radius:12px;
      display:flex; align-items:center; justify-content:center;
      background: var(--accent-soft);
      color: var(--accent);
    }
    .qa__label { font-size:12px; font-weight:500; line-height:1.4; color:var(--text); text-align:left; }
    .more-tools { display:flex; align-items:center; justify-content:center; gap:6px; margin-bottom:var(--space-5); }
    .more-tools button { min-height:38px; padding:0 14px; border:0; border-radius:999px; background:var(--surface-2); color:var(--text-muted); font:500 11.5px var(--font-app); cursor:pointer; }

    /* One-tap product tiles — horizontal scroll strip */
    .prods { margin-bottom: var(--space-5); }
    /* Today's spending — aligns with the other sections (edge inset from :host
       padding, bottom-margin rhythm). Amount left-aligned under the label so the
       card reads top-to-bottom instead of the number floating off to the right. */
    .today { margin-bottom: var(--space-5); padding: var(--space-4); cursor: pointer; }
    .today:active { opacity: 0.75; }
    .today__count svg { vertical-align: -2px; margin-left: 1px; }
    /* Matches the balance card's label→figure gap (space-2) so the 30px amount
       has room to breathe under the label instead of crowding it. */
    .today__head { display:flex; align-items:baseline; justify-content:space-between; gap:var(--space-2); margin-bottom:var(--space-2); }
    .today__lbl { font-weight:600; font-size:14px; }
    .today__count { color:var(--text-muted); font-size:13px; flex-shrink:0; }
    .today__amounts { display:flex; flex-wrap:wrap; gap:4px 16px; }
    .today__amt { font-size:24px; font-weight:600; text-align:left; letter-spacing:0; line-height:1.2; }
    /* Only add a gap under the amount when a limit bar / category chips follow it. */
    .today__amt:not(:last-child) { margin-bottom:var(--space-3); }
    .limit:last-child { margin-bottom:0; }
    .today__cats { display:flex; flex-wrap:wrap; gap:6px; }
    .today__chip { background:var(--bg); border-radius:999px; padding:4px 10px; font-size:12px; color:var(--text-muted); }
    .prods__head { display:flex; align-items:baseline; justify-content:space-between; margin-bottom:var(--space-3); }
    .prods__title { font-size:15px; font-weight:600; }
    .prods__all { border:none; background:none; color:var(--accent); font-size:12.5px; font-weight:500; cursor:pointer; font-family:var(--font-app); padding:0; }
    .prods__row { display:flex; gap:var(--space-3); overflow-x:auto; padding-bottom:4px; scrollbar-width:none; }
    .prods__row::-webkit-scrollbar { display:none; }
    .prod {
      position:relative; flex:0 0 auto; width:96px;
      display:flex; flex-direction:column; align-items:center; gap:5px;
      background:var(--surface); border:0.5px solid var(--hairline); border-radius:var(--radius-lg);
      padding:var(--space-3) var(--space-2); cursor:pointer; font-family:var(--font-app);
      color:var(--text); box-shadow:var(--shadow-sm);
      transition:transform .12s var(--ease-out), background .15s var(--ease-out);
    }
    .prod:active { transform:scale(0.96); background:var(--bg); }
    .prod__img { width:52px; height:52px; border-radius:12px; object-fit:cover; background:var(--bg); }
    .prod__img--ph { display:flex; align-items:center; justify-content:center; color:var(--text-muted); }
    .prod__name { font-size:12px; font-weight:500; max-width:100%; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; line-height:1.4; }
    .prod__price { font-size:12px; color:var(--text-muted); font-variant-numeric:tabular-nums; }
    .prod__done {
      position:absolute; inset:0; border-radius:var(--radius-lg);
      background:var(--success-soft); color:var(--success);
      display:flex; align-items:center; justify-content:center;
    }

    /* Daily-limit progress inside the Today widget */
    .limit { margin-bottom: var(--space-3); }
    .limit__track { height: 6px; border-radius: 999px; background: var(--bg); overflow: hidden; }
    .limit__fill { height: 100%; border-radius: 999px; background: var(--success); transition: width .3s var(--ease-out); }
    .limit__fill--over { background: var(--danger); }
    .limit__lbl { font-size: 12px; color: var(--text-muted); margin-top: 6px; line-height: 1.7; }
    .limit__lbl--over { color: var(--danger); font-weight: 500; }

    /* Recent transactions */
    .recent__head { display:flex; align-items:baseline; justify-content:space-between; margin-bottom:var(--space-3); }
    .recent__title { font-size:15px; font-weight:600; }
    .list { background:var(--surface); backdrop-filter:var(--glass-blur); -webkit-backdrop-filter:var(--glass-blur); border:var(--glass-border); border-radius:var(--radius-lg); overflow:hidden; box-shadow:var(--glass-shadow); }
    .row {
      display:flex; align-items:center; gap:var(--space-3); padding:13px var(--space-4);
      width:100%; border:none; border-bottom:0.5px solid var(--hairline); background:transparent;
      text-align:left; cursor:pointer; font-family:var(--font-app); transition:background .1s;
    }
    .row:active { background:var(--bg); }
    .row:last-child { border-bottom:none; }
    .row:disabled { cursor:default; opacity:1; }
    .sk-chip { width:40px; height:40px; border-radius:12px; flex-shrink:0; }
    .sk-lines { flex:1; display:flex; flex-direction:column; gap:6px; }
    .sk-l1 { height:12px; width:45%; }
    .sk-l2 { height:10px; width:28%; }

    .row__chip {
      width:40px; height:40px; border-radius:12px; flex-shrink:0;
      display:inline-flex; align-items:center; justify-content:center;
    }
    .row__chip svg { width:20px; height:20px; display:block; }
    /* Use shared --*-soft tokens so contrast is consistent across screens. */
    .row__chip--income { background:var(--success-soft); color:var(--success); }
    .row__chip--expense { background:var(--danger-soft); color:var(--danger); }

    .row__main { flex:1; min-width:0; display:flex; flex-direction:column; justify-content:center; gap:2px; }
    .row__cat { font-weight:500; font-size:14px; line-height:1.4; }
    .row__note { color:var(--text-muted); font-size:12px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }

    .muted { color:var(--text-muted); font-size:14px; padding:var(--space-3) 0; }

    /* Empty state — matches the global .empty primitive */
    .empty {
      display:flex; flex-direction:column; align-items:center; gap:var(--space-3);
      padding:var(--space-6); color:var(--text-muted); text-align:center; font-size:15px; line-height:1.7;
      background:var(--surface); border:0.5px solid var(--hairline); border-radius:var(--radius-lg);
    }
    .empty__cta { width:auto; padding:11px 18px; min-height:42px; margin-top:var(--space-1); font-size:14px; }

    /* Notifications Panel */
    .notif-panel { position:fixed; inset:0; z-index:100; display:flex; flex-direction:column; justify-content:flex-end; }
    .notif-panel__backdrop { position:absolute; inset:0; background:rgba(0,0,0,0.4); backdrop-filter:blur(3px); }
    .notif-panel__content {
      position:relative; background: var(--surface);
      border-radius:var(--radius-xl) var(--radius-xl) 0 0; border-top: 0.5px solid var(--hairline);
      max-height:calc(var(--app-height) * 0.8); min-height:calc(var(--app-height) * 0.4); display:flex; flex-direction:column;
      box-shadow: 0 -8px 30px rgba(0,0,0,0.12);
      animation: slideUp 0.28s var(--ease-out);
      padding-bottom: var(--safe-bottom);
    }
    @keyframes slideUp { from { transform:translateY(100%); } to { transform:translateY(0); } }
    
    .notif-header { display:flex; align-items:center; justify-content:space-between; padding:var(--space-4) var(--space-5); border-bottom:0.5px solid var(--hairline); }
    .notif-header__title { font-size:16px; font-weight:600; color:var(--text); }
    .notif-header__close { width:32px; height:32px; border-radius:50%; display:flex; align-items:center; justify-content:center; }
    
    .notif-list { flex:1; overflow-y:auto; padding:var(--space-2) 0; }
    .notif-empty { display:flex; flex-direction:column; align-items:center; justify-content:center; gap:var(--space-2); padding:var(--space-6) 0; color:var(--text-muted); font-size:13px; }
    
    .notif-item { display:flex; align-items:flex-start; gap:var(--space-3); padding:14px var(--space-5); border-bottom:0.5px solid var(--hairline); cursor:pointer; position:relative; }
    .notif-item:active { background:var(--bg); }
    .notif-item--unread { background:var(--accent-soft); }
    .notif-item__dot { width:6px; height:6px; border-radius:50%; background:transparent; margin-top: 8px; flex-shrink:0; }
    .notif-item--unread .notif-item__dot { background:var(--accent); }
    .notif-item__main { flex:1; min-width:0; text-align:left; }
    .notif-item__title { font-size:14px; font-weight:600; line-height:1.3; color:var(--text); }
    .notif-item__message { font-size:12.5px; color:var(--text-muted); margin-top:2px; line-height:1.45; }
    .notif-item__time { font-size:11px; color:var(--text-muted); margin-top:4px; }
    .notif-item__read { background:none; border:none; color:var(--text-muted); cursor:pointer; padding:6px; margin-top:2px; border-radius:4px; display:flex; align-items:center; justify-content:center; }
    .notif-item__read:active { background:var(--hairline); }
    
    .head__bell { position:relative; }
    .bell-badge { position:absolute; top:4px; right:4px; width:8px; height:8px; border-radius:50%; background:var(--accent); border:1.5px solid var(--surface); }
  `],
})
export class HomeComponent implements OnInit {
  private api = inject(ApiService);
  private router = inject(Router);
  private sanitizer = inject(DomSanitizer);
  private tg = inject(TelegramService);
  protected auth = inject(AuthService);
  protected prefs = inject(PrefsService);

  protected currencies: Currency[] = ['KHR', 'USD'];
  protected overviewCurrency = signal<Currency>(this.prefs.currency());
  protected month = financeMonthKey();

  protected loading = signal(true);
  protected balanceLoading = signal(true);
  protected balanceError = signal(false);
  protected txs = signal<TransactionDto[]>([]);
  private sum = signal<MonthlySummary | null>(null);
  private report = signal<FinancialReportDto | null>(null);

  /** Cash on hand per currency (all income − all expenses incl. debt transfers). */
  protected cashFor(cur: Currency): number {
    const block = this.report()?.currencies?.find((c) => c.currency === cur);
    return block?.cashMinor ?? 0;
  }

  protected netWorthFor(cur: Currency): number {
    return this.report()?.currencies?.find((c) => c.currency === cur)?.netWorthMinor ?? 0;
  }
  protected summaryFor(cur: Currency): CurrencySummary {
    return cur === 'KHR' ? this.khr() : this.usd();
  }

  /** Consecutive days (ending today, or yesterday if nothing logged yet today) with a transaction. */
  protected streak = computed(() => {
    const days = new Set(this.txs().map((t) => financeDateKey(new Date(t.occurredAt))));
    if (days.size === 0) return 0;
    const iso = (d: Date) => financeDateKey(d);
    const cursor = new Date();
    if (!days.has(iso(cursor))) cursor.setDate(cursor.getDate() - 1); // grace until end of today
    let count = 0;
    while (days.has(iso(cursor))) { count++; cursor.setDate(cursor.getDate() - 1); }
    return count;
  });

  protected showNotifications = signal(false);
  protected notifications = signal<NotificationDto[]>([]);
  protected unreadCount = computed(() => this.notifications().filter(n => !n.isRead).length);

  /** Saved (teach-once) products shown as one-tap tiles. */
  protected products = signal<ProductDto[]>([]);
  protected thumbs = signal<Record<number, string>>({});
  protected loggingId = signal<number | null>(null);
  protected loggedId = signal<number | null>(null);

  protected formatMoney = formatMoney;
  protected fmt = (minor: number) => formatMinor(minor, this.overviewCurrency());
  protected fmtCur = (minor: number, cur: Currency) => formatMinor(minor, cur);

  protected khr = computed<CurrencySummary>(() => {
    return this.sum()?.currencies?.find((c) => c.currency === 'KHR')
      ?? { currency: 'KHR', incomeMinor: 0, expenseMinor: 0, balanceMinor: 0 };
  });

  protected usd = computed<CurrencySummary>(() => {
    return this.sum()?.currencies?.find((c) => c.currency === 'USD')
      ?? { currency: 'USD', incomeMinor: 0, expenseMinor: 0, balanceMinor: 0 };
  });

  /** Run-rate projection: spend-so-far ÷ days-elapsed × days-in-month. Current month only. No AI — just a ratio. */
  protected projectedExpense = computed<number>(() => {
    const now = new Date();
    if (this.month !== financeMonthKey(now)) return 0;
    const expense = this.summaryFor(this.overviewCurrency()).expenseMinor;
    const dayOfMonth = now.getDate();
    if (expense <= 0 || dayOfMonth < 3) return 0; // too early in the month to be meaningful
    const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
    return Math.round((expense / dayOfMonth) * daysInMonth);
  });

  // bypassSecurityTrustHtml so Angular doesn't strip our inline <svg> markup.
  // The icon strings come from category-icon.ts (hard-coded), never user input.
  protected getIcon(t: TransactionDto): SafeHtml {
    return this.sanitizer.bypassSecurityTrustHtml(categoryIconSvg(t.categoryNameKh, t.type));
  }

  go(path: string): void {
    this.router.navigateByUrl(path);
  }

  goAdd(type: 'Expense' | 'Income'): void {
    this.router.navigate(['/add'], { queryParams: { type } });
  }

  selectOverviewCurrency(currency: Currency): void {
    this.overviewCurrency.set(currency);
    this.prefs.setCurrency(currency);
    this.tg.haptic();
  }

  openKhqr(): void {
    this.router.navigateByUrl('/khqr');
  }

  toggleNotifications(): void {
    const show = !this.showNotifications();
    this.showNotifications.set(show);
    if (show) {
      this.loadNotifications();
    }
  }

  protected loadNotifications(): void {
    this.api.listNotifications().subscribe({
      next: (list) => this.notifications.set(list),
      error: () => { /* non-fatal — leave the list empty rather than crashing the app */ },
    });
  }

  clickNotification(n: NotificationDto): void {
    if (!n.isRead) {
      this.api.markNotificationRead(n.id).subscribe({
        next: () => {
          this.notifications.update((list) =>
            list.map((item) => (item.id === n.id ? { ...item, isRead: true } : item))
          );
        },
        error: () => { /* non-fatal — leave state as-is rather than crashing the app */ },
      });
    }
    this.showNotifications.set(false);
    if (n.actionUrl) {
      this.router.navigateByUrl(n.actionUrl);
    }
  }

  markRead(event: Event, n: NotificationDto): void {
    event.stopPropagation();
    this.api.markNotificationRead(n.id).subscribe({
      next: () => {
        this.notifications.update((list) =>
          list.map((item) => (item.id === n.id ? { ...item, isRead: true } : item))
        );
      },
      error: () => { /* non-fatal — leave state as-is rather than crashing the app */ },
    });
  }

  protected formatTimeago(dateStr?: string | null): string {
    if (!dateStr) return '';
    try {
      const date = new Date(dateStr);
      const now = new Date();
      const diffMs = now.getTime() - date.getTime();
      const diffSec = Math.floor(diffMs / 1000);
      const diffMin = Math.floor(diffSec / 60);
      const diffHr = Math.floor(diffMin / 60);
      const diffDay = Math.floor(diffHr / 24);

      if (diffSec < 60) return 'មុននេះបន្តិច';
      if (diffMin < 60) return `មុននេះ ${diffMin} នាទី`;
      if (diffHr < 24) return `មុននេះ ${diffHr} ម៉ោង`;
      return `មុននេះ ${diffDay} ថ្ងៃ`;
    } catch {
      return '';
    }
  }

  edit(t: TransactionDto): void {
    if (this.canEditTransaction(t)) this.router.navigate(['/edit', t.id]);
  }

  protected canEditTransaction(t: TransactionDto): boolean {
    return t.canEdit ?? (!t.isTransfer || t.sourceKind === 'OpeningBalance' || t.note === 'សមតុល្យដើម');
  }

  protected transactionLabel(t: TransactionDto): string {
    if (t.sourceKind === 'OpeningBalance' || (t.isTransfer && t.note === 'សមតុល្យដើម')) return 'សមតុល្យដើម';
    if (t.isTransfer) return 'ផ្ទេរប្រាក់';
    return t.categoryNameKh || (t.type === 'Income' ? 'ចំណូល' : 'ចំណាយ');
  }

  ngOnInit(): void {
    this.api.summary(this.month).subscribe({
      next: (s) => this.sum.set(s),
      error: () => { /* non-fatal, fallback to default values */ }
    });
    this.api.listTransactions(this.month).subscribe({
      next: (t) => {
        this.txs.set(t);
        this.loading.set(false);
      },
      error: () => {
        this.loading.set(false); // prevent infinite loading skeleton
      }
    });
    this.loadNotifications();
    this.loadFinancialReport();

    // Load today's spending summary for the widget
    this.api.getTodaySummary().subscribe({
      next: (s) => this.todaySummary.set(s),
      error: () => { /* non-fatal */ }
    });

    // Daily limit (if the user set one) for the Today progress bar
    this.api.getPreferences().subscribe({
      next: (p) => this.dailyLimitMinor.set(p.dailyLimitMinor),
      error: () => { /* non-fatal — just no limit bar */ },
    });

    // Do not fetch optional product data when the shortcut is disabled on this device.
    if (this.prefs.featureVisible('products')) {
      this.api.listProducts().subscribe({
        next: (ps) => {
          this.products.set(ps);
          for (const p of ps.filter((x) => x.hasImage)) {
            this.api.getProductImage(p.id).subscribe({
              next: (blob) => this.thumbs.update((t) => ({ ...t, [p.id]: URL.createObjectURL(blob) })),
              error: () => { /* tile falls back to the placeholder icon */ },
            });
          }
        },
        error: () => { /* non-fatal — strip stays hidden */ },
      });
    }
  }

  protected loadFinancialReport(): void {
    this.balanceLoading.set(true);
    this.balanceError.set(false);
    this.api.financialReport().subscribe({
      next: (r) => { this.report.set(r); this.balanceLoading.set(false); },
      error: () => { this.balanceError.set(true); this.balanceLoading.set(false); },
    });
  }

  /** One tap = expense logged at the product's taught price/category. */
  logProduct(p: ProductDto): void {
    if (this.loggingId() !== null) return;
    this.loggingId.set(p.id);
    this.api.logProduct(p.id).subscribe({
      next: () => {
        this.loggingId.set(null);
        this.loggedId.set(p.id);
        setTimeout(() => this.loggedId.set(null), 1500);
        (window as any).Telegram?.WebApp?.HapticFeedback?.notificationOccurred?.('success');
        // Refresh everything the new expense changes.
        this.api.getTodaySummary().subscribe({ next: (s) => this.todaySummary.set(s), error: () => {} });
        this.api.listTransactions(this.month).subscribe({ next: (t) => this.txs.set(t), error: () => {} });
        this.api.summary(this.month).subscribe({ next: (s) => this.sum.set(s), error: () => {} });
      },
      error: () => { this.loggingId.set(null); },
    });
  }

  // Today summary signal
  todaySummary = signal<TodaySummary | null>(null);

  /** Soft daily limit (KHR riel) from user preferences; null = not set. */
  protected dailyLimitMinor = signal<number | null>(null);
  protected limitPct = computed(() => {
    const limit = this.dailyLimitMinor();
    const spent = this.todayKhrSpent();
    if (!limit || limit <= 0) return 0;
    return Math.min(100, Math.round((spent / limit) * 100));
  });
  protected limitOver = computed(() => {
    const limit = this.dailyLimitMinor();
    return limit != null && limit > 0 && this.todayKhrSpent() > limit;
  });

  protected todayFor(currency: Currency) {
    return this.todaySummary()?.currencies?.find((c) => c.currency === currency)
      ?? { currency, totalSpentMinor: 0, topCategories: [] };
  }
  protected todayKhrSpent(): number { return this.todayFor('KHR').totalSpentMinor; }
  protected todayCategories = computed(() => this.currencies.flatMap((currency) =>
    this.todayFor(currency).topCategories.map((c) => ({ ...c, currency, key: `${currency}:${c.name}` }))));

  formatTodayAmount(minor: number, currency: string): string {
    if (currency === 'USD') {
      return '$' + (minor / 100).toFixed(2);
    }
    return minor.toLocaleString('en-US') + '៛';
  }
}
