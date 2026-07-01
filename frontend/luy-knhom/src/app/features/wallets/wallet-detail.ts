import { Component, OnInit, inject, signal, ChangeDetectionStrategy } from '@angular/core';
import { DatePipe } from '@angular/common';
import { ActivatedRoute, Router } from '@angular/router';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';
import { ApiService } from '../../core/api.service';
import { Money, TransactionDto, WalletDto } from '../../core/models';
import { formatMinor } from '../../core/money';
import { categoryIconSvg } from '../../core/category-icon';

/**
 * Full-page wallet detail (route /wallets/:id) — replaces the old bottom sheet.
 * Tapping a wallet pushes this page; back returns to the list.
 */
@Component({
  selector: 'app-wallet-detail',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DatePipe],
  template: `
    <header class="wd-bar">
      <button class="wd-bar__back" (click)="back()" aria-label="back">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" width="20" height="20"><polyline points="15 18 9 12 15 6"/></svg>
      </button>
      <h1 class="wd-bar__title">{{ wallet()?.name || 'កាបូប' }}</h1>
      <span class="wd-bar__spacer"></span>
    </header>

    @if (wallet()?.balances?.length) {
      <section class="wd-bal card">
        <div class="wd-bal__lbl">សមតុល្យ</div>
        <div class="wd-bal__vals">
          @for (b of wallet()!.balances; track b.currency) {
            <span class="money wd-bal__v" [class.money--expense]="b.amountMinor < 0">{{ fmt(b) }}</span>
          }
        </div>
      </section>
    }

    <h2 class="wd-lbl">ប្រតិបត្តិការ</h2>
    @if (loading()) {
      <p class="muted">កំពុងផ្ទុក…</p>
    } @else if (txns().length === 0) {
      <div class="empty">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" width="40" height="40"><rect x="4" y="3" width="16" height="18" rx="2"/><line x1="8" y1="9" x2="16" y2="9"/><line x1="8" y1="13" x2="13" y2="13"/></svg>
        <p>មិនទាន់មានប្រតិបត្តិការក្នុងកាបូបនេះទេ</p>
      </div>
    } @else {
      <div class="list">
        @for (t of txns(); track t.id) {
          <div class="row hairline-b">
            <div class="row__chip row__chip--{{ t.type.toLowerCase() }}" [innerHTML]="icon(t)"></div>
            <div class="row__main">
              <div class="row__cat">{{ t.categoryNameKh || (t.type === 'Income' ? 'ចំណូល' : 'ចំណាយ') }}</div>
              <div class="row__date">{{ t.occurredAt | date:'d MMM y' }}</div>
            </div>
            <div class="money" [class.money--income]="t.type === 'Income'" [class.money--expense]="t.type === 'Expense'">
              {{ t.type === 'Income' ? '+' : '−' }}{{ fmt(t.amount) }}
            </div>
          </div>
        }
      </div>
    }
  `,
  styles: [`
    :host { display:block; padding:var(--space-4); max-width:600px; margin:0 auto; width:100%; }
    .wd-bar { display:flex; align-items:center; gap:var(--space-3); margin-bottom:var(--space-4); }
    .wd-bar__back {
      display:flex; align-items:center; justify-content:center; width:40px; height:40px;
      border:0.5px solid var(--hairline); border-radius:50%; background:var(--surface);
      color:var(--text); cursor:pointer; flex-shrink:0; transition:background .15s ease, transform .12s ease;
    }
    .wd-bar__back:active { transform:scale(0.94); background:var(--bg); }
    .wd-bar__title { flex:1; min-width:0; font-size:20px; font-weight:600; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
    .wd-bar__spacer { width:40px; flex-shrink:0; }

    .card { background:var(--surface); border:0.5px solid var(--hairline); border-radius:var(--radius-lg); }
    .wd-bal { padding:var(--space-5); margin-bottom:var(--space-4); }
    .wd-bal__lbl { font-size:13px; color:var(--text-muted); font-weight:500; margin-bottom:var(--space-2); }
    .wd-bal__vals { display:flex; flex-direction:column; gap:4px; }
    .wd-bal__v { font-size:26px; font-weight:700; text-align:left; font-variant-numeric:tabular-nums; }

    .wd-lbl { font-size:13px; color:var(--text-muted); font-weight:500; margin:0 0 var(--space-2); }
    .muted { color:var(--text-muted); font-size:14px; padding:var(--space-4) 0; text-align:center; }
    .empty {
      display:flex; flex-direction:column; align-items:center; gap:var(--space-3);
      padding:var(--space-6); color:var(--text-muted); text-align:center; font-size:14px; line-height:1.7;
      background:var(--surface); border:0.5px solid var(--hairline); border-radius:var(--radius-lg);
    }
    .list { background:var(--surface); border:0.5px solid var(--hairline); border-radius:var(--radius-lg); overflow:hidden; }
    .row { display:flex; align-items:center; gap:var(--space-3); padding:13px var(--space-4); }
    .row:last-child { border-bottom:none; }
    .row__chip { width:40px; height:40px; border-radius:12px; flex-shrink:0; display:inline-flex; align-items:center; justify-content:center; }
    .row__chip svg { width:20px; height:20px; display:block; }
    .row__chip--income { background:var(--success-soft); color:var(--success); }
    .row__chip--expense { background:var(--danger-soft); color:var(--danger); }
    .row__main { flex:1; min-width:0; display:flex; flex-direction:column; gap:2px; }
    .row__cat { font-size:14px; font-weight:500; line-height:1.4; }
    .row__date { font-size:12px; color:var(--text-muted); }
  `],
})
export class WalletDetailComponent implements OnInit {
  private api = inject(ApiService);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private sanitizer = inject(DomSanitizer);

  protected wallet = signal<WalletDto | null>(null);
  protected txns = signal<TransactionDto[]>([]);
  protected loading = signal(true);
  private id = 0;

  protected fmt = (m: Money) => formatMinor(m.amountMinor, m.currency);
  icon(t: TransactionDto): SafeHtml {
    return this.sanitizer.bypassSecurityTrustHtml(categoryIconSvg(t.categoryNameKh, t.type));
  }

  ngOnInit(): void {
    this.id = Number(this.route.snapshot.paramMap.get('id'));
    // Wallet name + balance: find it in the list (wallets are few).
    this.api.listWallets().subscribe({ next: (ws) => this.wallet.set(ws.find((w) => w.id === this.id) ?? null), error: () => {} });
    this.api.walletTransactions(this.id).subscribe({
      next: (t) => { this.txns.set(t); this.loading.set(false); },
      error: () => this.loading.set(false),
    });
  }

  back(): void { this.router.navigateByUrl('/wallets'); }
}
