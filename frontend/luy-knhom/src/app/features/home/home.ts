import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';
import { ApiService } from '../../core/api.service';
import { AuthService } from '../../core/auth.service';
import { CurrencySummary, Currency, MonthlySummary, TransactionDto } from '../../core/models';
import { formatMinor, formatMoney } from '../../core/money';
import { categoryIconSvg } from '../../core/category-icon';

@Component({
  selector: 'app-home',
  template: `
    <header class="head">
      <div>
        <div class="head__hello">សួស្ដី</div>
        <div class="head__name">{{ auth.user()?.displayName || 'អ្នកប្រើ' }}</div>
      </div>
      <button class="icon-btn head__bell" type="button" (click)="openNotifications()" aria-label="ការជូនដំណឹង">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" width="20" height="20"><path d="M18 8A6 6 0 006 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 01-3.46 0"/></svg>
      </button>
    </header>

    <section class="hero">
      <div class="hero__top">
        <div class="hero__label">សមតុល្យសរុប ({{ month }})</div>
        <div class="seg hero__seg">
          @for (c of currencies; track c) {
            <button class="seg__b" [class.seg__b--on]="currency() === c" (click)="currency.set(c)">{{ c }}</button>
          }
        </div>
      </div>
      <div class="hero__balance money" [class.money--expense]="active().balanceMinor < 0">
        {{ fmt(active().balanceMinor) }}
      </div>
      <div class="hero__row">
        <div class="pill">
          <div class="pill__icon pill__icon--income">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" width="14" height="14"><path d="M12 3v14M5 10l7 7 7-7"/></svg>
          </div>
          <div>
            <div class="pill__label">ចំណូល</div>
            <div class="money money--income pill__amount">{{ fmt(active().incomeMinor) }}</div>
          </div>
        </div>
        <div class="pill__divider"></div>
        <div class="pill">
          <div class="pill__icon pill__icon--expense">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" width="14" height="14"><path d="M12 21V7M5 14l7-7 7 7"/></svg>
          </div>
          <div>
            <div class="pill__label">ចំណាយ</div>
            <div class="money money--expense pill__amount">{{ fmt(active().expenseMinor) }}</div>
          </div>
        </div>
      </div>
    </section>

    <section class="quick">
      <button class="qa" type="button" (click)="go('/add')">
        <span class="qa__icon">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" width="22" height="22"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
        </span>
        <span class="qa__label">បន្ថែម</span>
      </button>
      <button class="qa" type="button" (click)="go('/debts')">
        <span class="qa__icon">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" width="22" height="22"><path d="M12 1v22"/><path d="M17 5H9.5a3.5 3.5 0 000 7h5a3.5 3.5 0 010 7H6"/></svg>
        </span>
        <span class="qa__label">ទារលុយ</span>
      </button>
      <button class="qa" type="button" (click)="go('/debts/new')">
        <span class="qa__icon">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" width="22" height="22"><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><path d="M14 14h3v3h-3z"/><path d="M21 14v.01M21 21v.01M17 21h4v-4"/></svg>
        </span>
        <span class="qa__label">ស្កេន</span>
      </button>
    </section>

    <section class="recent">
      <div class="recent__head">
        <h2 class="recent__title">ប្រតិបត្តិការថ្មីៗ</h2>
        @if (txs().length > 0) {
          <button class="recent__all" (click)="seeAll()">មើលទាំងអស់</button>
        }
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
  `,
  styles: [`
    :host { display:block; padding:var(--space-4); }

    /* Header */
    .head { display:flex; align-items:flex-start; justify-content:space-between; margin-bottom:var(--space-4); }
    .head__hello { color:var(--text-muted); font-size:12.5px; font-weight:400; letter-spacing:0.01em; }
    .head__name { font-size:20px; font-weight:600; line-height:1.3; }
    .head__bell { width:40px; height:40px; }

    /* Hero balance card */
    .hero {
      background:var(--surface); border:0.5px solid var(--hairline);
      border-radius:var(--radius-lg); padding:var(--space-5);
      margin-bottom:var(--space-4);
    }
    .hero__top { display:flex; align-items:center; justify-content:space-between; gap:var(--space-3); margin-bottom:6px; }
    .hero__label { color:var(--text-muted); font-size:12px; font-weight:400; letter-spacing:0.02em; }
    .hero__seg { flex:0 0 auto; width:118px; }
    .hero__seg .seg__b { padding:6px 10px; min-height:30px; font-size:12.5px; }
    /* Balance: 34px / 600, tabular (per CLAUDE.md). */
    .hero__balance { font-size:34px; font-weight:600; margin-bottom:var(--space-4); line-height:1.15; }
    .hero__row {
      display:flex; align-items:stretch;
      background:var(--bg); border-radius:var(--radius-md); overflow:hidden;
    }
    .pill {
      flex:1; display:flex; align-items:center; gap:var(--space-2);
      padding:var(--space-3) var(--space-3);
    }
    .pill__divider { width:0.5px; background:var(--hairline); }
    .pill__icon {
      width:28px; height:28px; border-radius:8px; display:flex; align-items:center; justify-content:center;
      flex-shrink:0;
    }
    .pill__icon--income { background:rgba(30,158,106,0.12); color:var(--success); }
    .pill__icon--expense { background:rgba(210,85,63,0.12); color:var(--danger); }
    .pill__label { font-size:11px; color:var(--text-muted); font-weight:400; }
    .pill__amount { font-size:14px; font-weight:600; }

    /* Quick-action tiles */
    .quick { display:grid; grid-template-columns:repeat(3, 1fr); gap:var(--space-3); margin-bottom:var(--space-5); }
    .qa {
      display:flex; flex-direction:column; align-items:center; justify-content:center; gap:var(--space-2);
      background:var(--surface); border:0.5px solid var(--hairline); border-radius:var(--radius-lg);
      padding:var(--space-4) var(--space-2); min-height:84px; cursor:pointer;
      font-family:var(--font-app); color:var(--text);
      transition:background .15s ease, transform .12s ease;
    }
    .qa:active { transform:scale(0.97); background:var(--bg); }
    .qa__icon {
      width:42px; height:42px; border-radius:var(--radius-md);
      display:flex; align-items:center; justify-content:center;
      background:var(--accent-soft); color:var(--accent);
    }
    .qa__label { font-size:13px; font-weight:500; line-height:1.4; }

    /* Recent transactions */
    .recent__head { display:flex; align-items:baseline; justify-content:space-between; margin-bottom:var(--space-3); }
    .recent__title { font-size:15px; font-weight:600; }
    .recent__all { background:none; border:none; color:var(--accent); font-size:13px; font-weight:500; cursor:pointer; font-family:var(--font-app); padding:0; }
    .list { background:var(--surface); border:0.5px solid var(--hairline); border-radius:var(--radius-lg); overflow:hidden; }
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

    /* Empty state */
    .empty {
      display:flex; flex-direction:column; align-items:center; gap:var(--space-3);
      padding:var(--space-6); color:var(--text-muted); text-align:center; font-size:14px; line-height:1.7;
      background:var(--surface); border:0.5px solid var(--hairline); border-radius:var(--radius-md);
    }
    .empty__cta { width:auto; padding:11px 18px; min-height:42px; margin-top:var(--space-1); font-size:14px; }
  `],
})
export class HomeComponent implements OnInit {
  private api = inject(ApiService);
  private router = inject(Router);
  private sanitizer = inject(DomSanitizer);
  protected auth = inject(AuthService);

  protected currencies: Currency[] = ['KHR', 'USD'];
  protected currency = signal<Currency>('KHR');
  protected month = new Date().toISOString().slice(0, 7);

  protected loading = signal(true);
  protected txs = signal<TransactionDto[]>([]);
  private sum = signal<MonthlySummary | null>(null);

  protected formatMoney = formatMoney;
  protected fmt = (minor: number) => formatMinor(minor, this.currency());

  protected active = computed<CurrencySummary>(() => {
    const cur = this.currency();
    return this.sum()?.currencies.find((c) => c.currency === cur)
      ?? { currency: cur, incomeMinor: 0, expenseMinor: 0, balanceMinor: 0 };
  });

  // bypassSecurityTrustHtml so Angular doesn't strip our inline <svg> markup.
  // The icon strings come from category-icon.ts (hard-coded), never user input.
  protected getIcon(t: TransactionDto): SafeHtml {
    return this.sanitizer.bypassSecurityTrustHtml(categoryIconSvg(t.categoryNameKh, t.type));
  }

  go(path: string): void {
    this.router.navigateByUrl(path);
  }

  openNotifications(): void {
    // No dedicated notifications screen yet — reminders live in settings.
    this.router.navigateByUrl('/settings');
  }

  edit(t: TransactionDto): void {
    this.router.navigate(['/edit', t.id]);
  }

  seeAll(): void {
    this.router.navigateByUrl('/history');
  }

  ngOnInit(): void {
    this.api.summary(this.month).subscribe((s) => this.sum.set(s));
    this.api.listTransactions(this.month).subscribe((t) => {
      this.txs.set(t);
      this.loading.set(false);
    });
  }
}
