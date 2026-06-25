import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { ApiService } from '../../core/api.service';
import { AuthService } from '../../core/auth.service';
import { CurrencySummary, Currency, MonthlySummary, TransactionDto } from '../../core/models';
import { formatMinor, formatMoney } from '../../core/money';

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
          <span class="pill__k">ចំណូល</span>
          <span class="money money--income">{{ fmt(active().incomeMinor) }}</span>
        </div>
        <div class="pill">
          <span class="pill__k">ចំណាយ</span>
          <span class="money money--expense">{{ fmt(active().expenseMinor) }}</span>
        </div>
      </div>
    </section>

    <section class="recent">
      <h2 class="recent__title">ប្រតិបត្តិការថ្មីៗ</h2>
      @if (loading()) {
        <p class="muted">កំពុងផ្ទុក…</p>
      } @else if (txs().length === 0) {
        <p class="muted">មិនទាន់មានប្រតិបត្តិការ។ ចុច + ដើម្បីបន្ថែម។</p>
      } @else {
        <div class="list">
          @for (t of txs(); track t.id) {
            <div class="row hairline-b">
              <div class="row__icon">{{ t.categoryIcon || (t.type === 'Income' ? '💰' : '📦') }}</div>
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
    .head { display:flex; align-items:flex-start; justify-content:space-between; margin-bottom:var(--space-4); }
    .head__hello { color:var(--text-muted); font-size:13px; }
    .head__name { font-size:18px; font-weight:600; }
    .toggle { display:flex; background:var(--surface); border-radius:999px; padding:3px; gap:2px; }
    .toggle__btn { border:none; background:transparent; color:var(--text-muted); padding:5px 14px;
      border-radius:999px; font-size:13px; font-weight:500; cursor:pointer; }
    .toggle__btn--on { background:var(--accent); color:var(--accent-text); }
    .hero { background:var(--surface); border-radius:var(--radius-lg); padding:var(--space-5);
      text-align:center; margin-bottom:var(--space-5); }
    .hero__label { color:var(--text-muted); font-size:13px; }
    .hero__balance { font-size:38px; font-weight:600; margin:var(--space-2) 0 var(--space-4); }
    .hero__row { display:flex; gap:var(--space-3); }
    .pill { flex:1; display:flex; flex-direction:column; align-items:center; gap:2px;
      padding:var(--space-3); border-radius:var(--radius-md); background:var(--bg); }
    .pill__k { color:var(--text-muted); font-size:12px; }
    .recent__title { font-size:15px; font-weight:600; margin-bottom:var(--space-2); }
    .muted { color:var(--text-muted); font-size:14px; }
    .list { background:var(--surface); border-radius:var(--radius-md); overflow:hidden; }
    .row { display:flex; align-items:center; gap:var(--space-3); padding:var(--space-3) var(--space-4); }
    .row:last-child { border-bottom:none; }
    .row__icon { font-size:22px; }
    .row__main { flex:1; min-width:0; }
    .row__cat { font-weight:500; }
    .row__note { color:var(--text-muted); font-size:12px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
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

  ngOnInit(): void {
    this.api.summary(this.month).subscribe((s) => this.sum.set(s));
    this.api.listTransactions(this.month).subscribe((t) => {
      this.txs.set(t);
      this.loading.set(false);
    });
  }
}
