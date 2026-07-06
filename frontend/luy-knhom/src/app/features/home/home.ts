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
        <span class="bal__label">សមតុល្យសរុប</span>
        <div class="bal__toggle">
          <button class="bal__tg" [class.bal__tg--on]="currency() === 'KHR'" (click)="prefs.setCurrency('KHR')">៛</button>
          <button class="bal__tg" [class.bal__tg--on]="currency() === 'USD'" (click)="prefs.setCurrency('USD')">$</button>
        </div>
      </div>

      <div class="money bal__total" [class.money--expense]="totalCash() < 0">{{ fmt(totalCash()) }}</div>
      <div class="bal__alt">≈ {{ fmtCur(totalCashAlt(), currency() === 'KHR' ? 'USD' : 'KHR') }} · 1$ = {{ rateText() }}៛</div>

      <div class="bal__lines">
        <div class="bal__line">
          <span class="bal__line-ic bal__line-ic--in">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" width="14" height="14"><path d="M12 5v14M19 12l-7 7-7-7"/></svg>
          </span>
          <span class="bal__line-lbl">ចំណូលសរុបខែនេះ</span>
          <span class="money money--income bal__line-val">+{{ fmt(totalIncome()) }}</span>
        </div>
        <div class="bal__line">
          <span class="bal__line-ic bal__line-ic--out">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" width="14" height="14"><path d="M12 19V5M5 12l7-7 7 7"/></svg>
          </span>
          <span class="bal__line-lbl">ចំណាយខែនេះ</span>
          <span class="money money--expense bal__line-val">−{{ fmt(totalExpense()) }}</span>
        </div>
      </div>
    </section>

    @if (safeToSpend() > 0) {
      <div class="safe-banner">
        <div class="safe-banner__icon">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" width="18" height="18"><path d="M9.94 14.06A2 2 0 008.5 12.63l-6.14-1.58a.5.5 0 010-.96L8.5 8.5a2 2 0 001.44-1.44l1.58-6.13a.5.5 0 01.96 0L14.06 7.06A2 2 0 0015.5 8.5l6.13 1.58a.5.5 0 010 .96L15.5 12.63a2 2 0 00-1.44 1.43l-1.58 6.14a.5.5 0 01-.96 0z"/></svg>
        </div>
        <div class="safe-banner__text">
          អ្នកអាចចាយបាន <strong class="money money--income">{{ fmt(safeToSpend()) }}</strong> ក្នុងមួយថ្ងៃ
        </div>
      </div>
    }

    @if (projectedExpense() > 0) {
      <!-- Tappable: opens the cash-flow projection page this line summarizes. -->
      <button class="forecast" type="button" (click)="go('/cashflow')">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" width="15" height="15"><path d="M23 6l-9.5 9.5-5-5L1 18"/><path d="M17 6h6v6"/></svg>
        <span>តាមនិន្នាការ ខែនេះអ្នកនឹងចាយ ~<strong class="money money--expense">{{ fmt(projectedExpense()) }}</strong></span>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" width="14" height="14" class="forecast__chev"><polyline points="9 18 15 12 9 6"/></svg>
      </button>
    }
      @if (netWorth() !== null) {
        <button class="networth card" type="button" (click)="go('/report')">
          <div class="networth__left">
            <div class="networth__label">ទ្រព្យសម្បត្តិសុទ្ធ (រួមបញ្ចូលបំណុល)</div>
            <div class="money networth__val" [class.money--expense]="netWorth()! < 0">{{ fmt(netWorth()!) }}</div>
          </div>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" width="16" height="16" class="networth__chevron"><polyline points="9 18 15 12 9 6"/></svg>
        </button>
      }

    <section class="quick">
      <button class="qa" type="button" (click)="go('/add')">
        <span class="qa__icon" aria-hidden="true">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" width="22" height="22"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
        </span>
        <span class="qa__label">បន្ថែម</span>
      </button>
      <button class="qa" type="button" (click)="openKhqr()">
        <span class="qa__icon" aria-hidden="true">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" width="22" height="22"><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><path d="M14 14h3v3h-3z"/><path d="M21 14v.01M21 21v.01M17 21h4v-4"/></svg>
        </span>
        <span class="qa__label">ទទួលប្រាក់</span>
      </button>
      <button class="qa" type="button" (click)="go('/scan')">
        <span class="qa__icon" aria-hidden="true">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" width="22" height="22"><path d="M3 7V5a2 2 0 0 1 2-2h2"/><path d="M17 3h2a2 2 0 0 1 2 2v2"/><path d="M21 17v2a2 2 0 0 1-2 2h-2"/><path d="M7 21H5a2 2 0 0 1-2-2v-2"/><line x1="7" y1="12" x2="17" y2="12"/></svg>
        </span>
        <span class="qa__label">ស្កេន AI</span>
      </button>
      <button class="qa" type="button" (click)="go('/products')">
        <span class="qa__icon" aria-hidden="true">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" width="22" height="22"><path d="m7.5 4.27 9 5.15"/><path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z"/><path d="m3.3 7 8.7 5 8.7-5"/><path d="M12 22V12"/></svg>
        </span>
        <span class="qa__label">ទំនិញ</span>
      </button>
      <button class="qa" type="button" (click)="go('/goals')">
        <span class="qa__icon" aria-hidden="true">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" width="22" height="22"><circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/></svg>
        </span>
        <span class="qa__label">គោលដៅ</span>
      </button>
      <button class="qa" type="button" (click)="go('/budgets')">
        <span class="qa__icon" aria-hidden="true">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" width="22" height="22"><rect x="2" y="4" width="20" height="16" rx="2" ry="2"/><line x1="2" y1="10" x2="22" y2="10"/></svg>
        </span>
        <span class="qa__label">កញ្ចប់លុយ</span>
      </button>
    </section>

    <!-- One-tap saved products: tap a tile to log the expense at its taught price -->
    @if (products().length > 0) {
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
      <div class="money today__amt">
        {{ todaySummary() ? formatTodayAmount(todaySummary()!.totalSpentMinor, todaySummary()!.currency) : '០៛' }}
      </div>
      @if (dailyLimitMinor() !== null && todaySummary()) {
        <div class="limit">
          <div class="limit__track">
            <div class="limit__fill" [class.limit__fill--over]="limitOver()" [style.width.%]="limitPct()"></div>
          </div>
          <div class="limit__lbl" [class.limit__lbl--over]="limitOver()">
            @if (limitOver()) {
              លើសដែនកំណត់ {{ formatTodayAmount(todaySummary()!.totalSpentMinor - dailyLimitMinor()!, 'KHR') }}
            } @else {
              នៅសល់ {{ formatTodayAmount(dailyLimitMinor()! - todaySummary()!.totalSpentMinor, 'KHR') }} ក្នុងដែនកំណត់ថ្ងៃនេះ
            }
          </div>
        </div>
      }
      @if (todaySummary()?.topCategories?.length) {
        <div class="today__cats">
          @for (cat of todaySummary()!.topCategories; track cat.name) {
            <span class="today__chip">{{ cat.name }} {{ formatTodayAmount(cat.amountMinor, todaySummary()!.currency) }}</span>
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
            <button class="row hairline-b" (click)="edit(t)">
              <div class="row__chip row__chip--{{ t.type.toLowerCase() }}" [innerHTML]="getIcon(t)"></div>
              <div class="row__main">
                <div class="row__cat">{{ t.categoryNameKh || (t.type === 'Income' ? 'ចំណូល' : 'ចំណាយ') }}</div>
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
      .head, .bal, .networth, .quick, .prods, .today {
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
        border-radius: 24px !important;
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

    .networth { display:flex; align-items:center; justify-content:space-between; width:100%; gap:var(--space-3);
      padding:var(--space-4); margin-bottom:var(--space-4); border:0.5px solid var(--hairline);
      background:var(--surface); box-shadow:var(--shadow-sm);
      border-radius:var(--radius-lg); cursor:pointer; text-align:left; font-family:var(--font-app);
      transition:transform .12s var(--ease-out), background .15s var(--ease-out); }
    .networth:active { transform:scale(0.98); background:var(--bg); }
    .networth__label { font-size:12.5px; color:var(--text-muted); }
    .networth__val { font-size:20px; font-weight:600; text-align:left; font-variant-numeric:tabular-nums; margin-top:2px; }
    .networth__chevron { color:var(--text-muted); opacity:0.5; flex-shrink:0; }
    .head__bell { width:40px; height:40px; }

    /* Balance card — combined total (KHR+USD via rate) + income / spent breakdown */
    .bal { padding: var(--space-5); margin-bottom: var(--space-4); }
    .bal__top { display: flex; align-items: center; justify-content: space-between; gap: var(--space-2); margin-bottom: var(--space-2); }
    .bal__label { font-size: 13px; color: var(--text-muted); font-weight: 500; letter-spacing: 0.01em; }
    .bal__toggle { display: flex; background: var(--bg); border: 0.5px solid var(--hairline); border-radius: 999px; padding: 2px; gap: 2px; }
    .bal__tg {
      min-width: 30px; padding: 4px 10px; border: none; background: transparent; color: var(--text-muted);
      border-radius: 999px; font-size: 13px; font-weight: 600; cursor: pointer; font-family: var(--font-app);
      transition: background .15s var(--ease-out), color .15s var(--ease-out);
    }
    .bal__tg--on { background: var(--surface); color: var(--accent); box-shadow: var(--shadow-sm); }

    .bal__total { font-size: clamp(30px, 9vw, 40px); font-weight: 600; color: var(--text); line-height: 1.1; letter-spacing: -0.02em; text-align: left; overflow-wrap: anywhere; }
    .bal__alt { font-size: 13px; font-weight: 500; color: var(--text-muted); font-variant-numeric: tabular-nums; margin-top: 4px; }

    .bal__lines { display: flex; flex-direction: column; gap: var(--space-2); margin-top: var(--space-4); padding-top: var(--space-4); border-top: 0.5px solid var(--hairline); }
    .bal__line { display: flex; align-items: center; gap: var(--space-2); }
    .bal__line-ic { width: 28px; height: 28px; border-radius: 8px; display: flex; align-items: center; justify-content: center; flex-shrink: 0; }
    .bal__line-ic--in { background: var(--success-soft); color: var(--success); }
    .bal__line-ic--out { background: var(--danger-soft); color: var(--danger); }
    .bal__line-lbl { flex: 1; min-width: 0; font-size: 13px; color: var(--text-muted); }
    .bal__line-val { font-size: 15px; font-weight: 600; }

    /* Safe to Spend Banner */
    .safe-banner {
      margin-top:var(--space-4);
      background: var(--accent-soft);
      border-radius: var(--radius-md);
      padding: var(--space-3);
      display: flex;
      align-items: center;
      gap: var(--space-3);
    }
    .safe-banner__icon {
      display: flex; align-items: center; justify-content: center;
      color: var(--success); flex-shrink: 0;
    }
    .safe-banner__text {
      font-size: 13px;
      color: var(--text);
    }
    .safe-banner .money--income {
      font-size: 14.5px;
    }

    /* Run-rate forecast line */
    .forecast {
      margin-top: var(--space-3);
      display: flex; align-items: center; gap: var(--space-2);
      font-size: 12.5px; color: var(--text-muted); line-height: 1.6;
      width: 100%; background: none; border: none; padding: 0; text-align: left;
      cursor: pointer; font-family: var(--font-app);
    }
    .forecast:active { opacity: 0.7; }
    .forecast svg { color: var(--danger); flex-shrink: 0; }
    .forecast span { flex: 1; min-width: 0; }
    .forecast__chev { color: var(--text-muted) !important; }
    .forecast .money--expense { font-size: 13px; }

    /* Quick-action tiles — 3 columns so the 6 tiles form 2 even rows
       (4 columns left an awkward half-empty last row and cramped Khmer labels). */
    .quick { display:grid; grid-template-columns:repeat(3, 1fr); gap:var(--space-3); margin-bottom:var(--space-5); }
    .qa {
      display:flex; flex-direction:column; align-items:center; justify-content:center; gap:var(--space-2);
      background: var(--surface);
      border: 0.5px solid var(--hairline);
      border-radius: var(--radius-lg);
      padding: var(--space-4) var(--space-2); min-height:88px; cursor:pointer;
      font-family:var(--font-app); color:var(--text);
      box-shadow: var(--shadow-sm);
      transition: transform .12s var(--ease-out), background .15s var(--ease-out);
    }
    .qa:active { transform:scale(0.96); background:var(--surface-2); }
    .qa__icon {
      width:44px; height:44px; border-radius: 12px;
      display:flex; align-items:center; justify-content:center;
      background: var(--accent-soft);
      color: var(--accent);
    }
    .qa__label { font-size:12px; font-weight:500; line-height:1.4; color: var(--text); }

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
    .today__amt { font-size:30px; font-weight:700; text-align:left; letter-spacing:-0.02em; line-height:1.1; }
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
  protected currency = this.prefs.currency;
  protected month = new Date().toISOString().slice(0, 7);

  protected loading = signal(true);
  protected txs = signal<TransactionDto[]>([]);
  private sum = signal<MonthlySummary | null>(null);
  private report = signal<FinancialReportDto | null>(null);

  /** Net worth for the currently selected currency (null until loaded / if no data). */
  protected netWorth = computed<number | null>(() => {
    const r = this.report();
    if (!r) return null;
    const block = r.currencies?.find((c) => c.currency === this.currency());
    return block ? block.netWorthMinor : null;
  });

  /** USD→KHR rate: user's configured rate (report or profile), fallback 4100. */
  private rate = computed(() => this.report()?.usdToKhrRate || this.auth.user()?.usdToKhrRate || 4100);
  protected rateText = computed(() => Math.round(this.rate()).toLocaleString('en-US'));

  /** Convert (riel + cents) into one currency's minor units, via the rate.
   *  KHR minor = riel, USD minor = cents. */
  private toCur(khrRiel: number, usdCents: number, cur: Currency): number {
    const r = this.rate();
    return cur === 'KHR'
      ? Math.round(khrRiel + (usdCents * r) / 100)   // → riel
      : Math.round(usdCents + (khrRiel / r) * 100);  // → cents
  }

  /** Cash on hand per currency (all income − all expenses incl. debt transfers).
   *  Falls back to this-month balance until the report loads. */
  private cashFor(cur: Currency): number {
    const block = this.report()?.currencies?.find((c) => c.currency === cur);
    if (block) return block.cashMinor;
    return (this.sum()?.currencies?.find((c) => c.currency === cur)?.balanceMinor) ?? 0;
  }

  /** ONE combined balance (all money you have), converted to the display currency. */
  protected totalCash = computed(() => this.toCur(this.cashFor('KHR'), this.cashFor('USD'), this.currency()));
  protected totalCashAlt = computed(() =>
    this.toCur(this.cashFor('KHR'), this.cashFor('USD'), this.currency() === 'KHR' ? 'USD' : 'KHR'));

  /** Total income / expense this month, combined across currencies → display currency. */
  protected totalIncome = computed(() => this.toCur(this.khr().incomeMinor, this.usd().incomeMinor, this.currency()));
  protected totalExpense = computed(() => this.toCur(this.khr().expenseMinor, this.usd().expenseMinor, this.currency()));

  /** Consecutive days (ending today, or yesterday if nothing logged yet today) with a transaction. */
  protected streak = computed(() => {
    const days = new Set(this.txs().map((t) => t.occurredAt.slice(0, 10)));
    if (days.size === 0) return 0;
    const iso = (d: Date) => d.toISOString().slice(0, 10);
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
  protected fmt = (minor: number) => formatMinor(minor, this.currency());
  protected fmtCur = (minor: number, cur: Currency) => formatMinor(minor, cur);

  protected khr = computed<CurrencySummary>(() => {
    return this.sum()?.currencies?.find((c) => c.currency === 'KHR')
      ?? { currency: 'KHR', incomeMinor: 0, expenseMinor: 0, balanceMinor: 0 };
  });

  protected usd = computed<CurrencySummary>(() => {
    return this.sum()?.currencies?.find((c) => c.currency === 'USD')
      ?? { currency: 'USD', incomeMinor: 0, expenseMinor: 0, balanceMinor: 0 };
  });

  protected active = computed<CurrencySummary>(() => {
    const cur = this.currency();
    return this.sum()?.currencies?.find((c) => c.currency === cur)
      ?? { currency: cur, incomeMinor: 0, expenseMinor: 0, balanceMinor: 0 };
  });

  protected safeToSpend = computed<number>(() => {
    const balance = this.active().balanceMinor;
    if (balance <= 0) return 0;

    const now = new Date();
    const isCurrentMonth = this.month === now.toISOString().slice(0, 7);
    let remainingDays = 1;
    
    if (isCurrentMonth) {
      const lastDayOfMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
      remainingDays = lastDayOfMonth - now.getDate() + 1;
    }

    return Math.floor(balance / remainingDays);
  });

  /** Run-rate projection: spend-so-far ÷ days-elapsed × days-in-month. Current month only. No AI — just a ratio. */
  protected projectedExpense = computed<number>(() => {
    const now = new Date();
    if (this.month !== now.toISOString().slice(0, 7)) return 0;
    const expense = this.active().expenseMinor;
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
    this.router.navigate(['/edit', t.id]);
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
    this.api.financialReport().subscribe({
      next: (r) => this.report.set(r),
      error: () => { /* non-fatal */ },
    });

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

    // Saved products for the one-tap strip (hidden when the user has none)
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
    const spent = this.todaySummary()?.totalSpentMinor ?? 0;
    if (!limit || limit <= 0) return 0;
    return Math.min(100, Math.round((spent / limit) * 100));
  });
  protected limitOver = computed(() => {
    const limit = this.dailyLimitMinor();
    return limit != null && limit > 0 && (this.todaySummary()?.totalSpentMinor ?? 0) > limit;
  });

  formatTodayAmount(minor: number, currency: string): string {
    if (currency === 'USD') {
      return '$' + (minor / 100).toFixed(2);
    }
    return minor.toLocaleString('en-US') + '៛';
  }
}

