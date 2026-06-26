import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { ApiService } from '../../core/api.service';
import { AuthService } from '../../core/auth.service';
import { CurrencySummary, Currency, MonthlySummary, TransactionDto } from '../../core/models';
import { formatMinor, formatMoney } from '../../core/money';

// SVG icon path data by category keyword
function categoryIconSvg(nameKh: string | null | undefined, type: string): string {
  const n = (nameKh || '').toLowerCase();
  if (n.includes('កាហ្វេ') || n.includes('coffee') || n.includes('ភេសជ្ជៈ')) return ICONS.coffee;
  if (n.includes('ម្ហូប') || n.includes('food') || n.includes('ញ៉ាំ')) return ICONS.food;
  if (n.includes('ប្រាក់') || n.includes('salary') || n.includes('ប្រាក់ខែ') || n.includes('ចំណូល')) return ICONS.income;
  if (n.includes('ដឹកជញ្ជូន') || n.includes('ឡាន') || n.includes('transport')) return ICONS.transport;
  if (n.includes('ហាង') || n.includes('ទិញ') || n.includes('shop') || n.includes('store')) return ICONS.shopping;
  if (n.includes('ភ្ញៀវ') || n.includes('person') || n.includes('មនុស្ស')) return ICONS.person;
  if (n.includes('ផ្ទះ') || n.includes('house') || n.includes('home')) return ICONS.home;
  if (n.includes('សុខភាព') || n.includes('health') || n.includes('ពេទ្យ')) return ICONS.health;
  return type === 'Income' ? ICONS.income : ICONS.expense;
}

const STROKE = `stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"`;
const ICONS = {
  income:   `<svg viewBox="0 0 24 24" fill="none" ${STROKE}><path d="M12 3v14M5 10l7 7 7-7"/></svg>`,
  expense:  `<svg viewBox="0 0 24 24" fill="none" ${STROKE}><path d="M12 21V7M5 14l7-7 7 7"/></svg>`,
  coffee:   `<svg viewBox="0 0 24 24" fill="none" ${STROKE}><path d="M17 8h1a4 4 0 010 8h-1"/><path d="M3 8h14v9a4 4 0 01-4 4H7a4 4 0 01-4-4V8z"/><line x1="6" y1="2" x2="6" y2="4"/><line x1="10" y1="2" x2="10" y2="4"/><line x1="14" y1="2" x2="14" y2="4"/></svg>`,
  food:     `<svg viewBox="0 0 24 24" fill="none" ${STROKE}><path d="M18 8h1a4 4 0 010 8h-1v-8z"/><path d="M2 8h16v9a4 4 0 01-4 4H6a4 4 0 01-4-4V8z"/><line x1="6" y1="2" x2="6" y2="4"/><line x1="10" y1="2" x2="10" y2="4"/><line x1="14" y1="2" x2="14" y2="4"/></svg>`,
  transport:`<svg viewBox="0 0 24 24" fill="none" ${STROKE}><rect x="1" y="3" width="15" height="13" rx="2"/><polygon points="16 8 20 8 23 11 23 16 16 16 16 8"/><circle cx="5.5" cy="18.5" r="2.5"/><circle cx="18.5" cy="18.5" r="2.5"/></svg>`,
  shopping: `<svg viewBox="0 0 24 24" fill="none" ${STROKE}><circle cx="9" cy="21" r="1"/><circle cx="20" cy="21" r="1"/><path d="M1 1h4l2.68 13.39a2 2 0 002 1.61h9.72a2 2 0 002-1.61L23 6H6"/></svg>`,
  person:   `<svg viewBox="0 0 24 24" fill="none" ${STROKE}><path d="M20 21v-2a4 4 0 00-4-4H8a4 4 0 00-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>`,
  home:     `<svg viewBox="0 0 24 24" fill="none" ${STROKE}><path d="M3 10.5L12 3l9 7.5V20a1 1 0 01-1 1H4a1 1 0 01-1-1V10.5z"/></svg>`,
  health:   `<svg viewBox="0 0 24 24" fill="none" ${STROKE}><polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/></svg>`,
  generic:  `<svg viewBox="0 0 24 24" fill="none" ${STROKE}><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>`,
};

@Component({
  selector: 'app-home',
  template: `
    <header class="head">
      <div>
        <div class="head__hello">សួស្ដី</div>
        <div class="head__name">{{ auth.user()?.displayName || 'អ្នកប្រើ' }}</div>
      </div>
      <div class="toggle">
        @for (c of currencies; track c) {
          <button class="toggle__btn" [class.toggle__btn--on]="currency() === c" (click)="currency.set(c)">{{ c }}</button>
        }
      </div>
    </header>

    <section class="hero">
      <div class="hero__label">សមតុល្យសរុប ({{ month }})</div>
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

    <section class="recent">
      <h2 class="recent__title">ប្រតិបត្តិការថ្មីៗ</h2>
      @if (loading()) {
        <p class="muted">កំពុងផ្ទុក…</p>
      } @else if (txs().length === 0) {
        <div class="empty">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" width="40" height="40"><rect x="4" y="3" width="16" height="18" rx="2"/><line x1="8" y1="9" x2="16" y2="9"/><line x1="8" y1="13" x2="13" y2="13"/></svg>
          <p>មិនទាន់មានប្រតិបត្តិការ — ចុច + ដើម្បីបន្ថែម</p>
        </div>
      } @else {
        <div class="list">
          @for (t of txs(); track t.id) {
            <div class="row hairline-b">
              <div class="row__chip row__chip--{{ t.type.toLowerCase() }}" [innerHTML]="getIcon(t)"></div>
              <div class="row__main">
                <div class="row__cat">{{ t.categoryNameKh || (t.type === 'Income' ? 'ចំណូល' : 'ចំណាយ') }}</div>
                @if (t.note) { <div class="row__note">{{ t.note }}</div> }
              </div>
              <div class="money" [class.money--income]="t.type === 'Income'" [class.money--expense]="t.type === 'Expense'">
                {{ t.type === 'Income' ? '+' : '−' }}{{ formatMoney(t.amount) }}
              </div>
            </div>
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
    .toggle { display:flex; background:var(--surface); border-radius:999px; padding:3px; gap:2px; }
    .toggle__btn {
      border:none; background:transparent; color:var(--text-muted); padding:5px 15px;
      border-radius:999px; font-size:12.5px; font-weight:500; cursor:pointer;
      transition:background 0.15s ease, color 0.15s ease;
    }
    .toggle__btn--on { background:var(--accent); color:var(--accent-text); }

    /* Hero balance card */
    .hero {
      background:var(--surface); border-radius:var(--radius-lg); padding:var(--space-5);
      margin-bottom:var(--space-5);
    }
    .hero__label { color:var(--text-muted); font-size:12px; font-weight:400; letter-spacing:0.02em; margin-bottom:4px; }
    .hero__balance { font-size:40px; font-weight:600; margin-bottom:var(--space-4); line-height:1.1; }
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

    /* Recent transactions */
    .recent__title { font-size:15px; font-weight:600; margin-bottom:var(--space-3); }
    .list { background:var(--surface); border-radius:var(--radius-md); overflow:hidden; }
    .row { display:flex; align-items:center; gap:var(--space-3); padding:13px var(--space-4); }
    .row:last-child { border-bottom:none; }

    .row__chip {
      width:40px; height:40px; border-radius:12px; flex-shrink:0;
      display:flex; align-items:center; justify-content:center;
    }
    .row__chip svg { width:20px; height:20px; }
    .row__chip--income { background:rgba(30,158,106,0.1); color:var(--success); }
    .row__chip--expense { background:rgba(210,85,63,0.1); color:var(--danger); }

    .row__main { flex:1; min-width:0; }
    .row__cat { font-weight:500; font-size:14px; line-height:1.4; }
    .row__note { color:var(--text-muted); font-size:12px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }

    .muted { color:var(--text-muted); font-size:14px; padding:var(--space-3) 0; }

    /* Empty state */
    .empty {
      display:flex; flex-direction:column; align-items:center; gap:var(--space-3);
      padding:var(--space-6); color:var(--text-muted); text-align:center; font-size:14px; line-height:1.7;
      background:var(--surface); border-radius:var(--radius-md);
    }
  `],
})
export class HomeComponent implements OnInit {
  private api = inject(ApiService);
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

  protected getIcon(t: TransactionDto): string {
    return categoryIconSvg(t.categoryNameKh, t.type);
  }

  ngOnInit(): void {
    this.api.summary(this.month).subscribe((s) => this.sum.set(s));
    this.api.listTransactions(this.month).subscribe((t) => {
      this.txs.set(t);
      this.loading.set(false);
    });
  }
}
