import { Component, OnInit, computed, inject, signal, ChangeDetectionStrategy, effect } from '@angular/core';
import { DatePipe } from '@angular/common';
import { Router } from '@angular/router';
import { ApiService } from '../../core/api.service';
import { PrefsService } from '../../core/prefs.service';
import { DebtDirection, DebtDto, DebtDashboardDto, Currency, Money } from '../../core/models';
import { formatMoney } from '../../core/money';
import { TelegramService } from '../../core/telegram.service';

@Component({
  selector: 'app-debts',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <header class="dh">
      <h1 class="dh__t">បំណុល</h1>
    </header>

    @if (dashKhr() && dashUsd()) {
      <div class="dash">
        <div class="dash__grid">
          <div class="dash__card dash__card--income">
            <div class="dash__lbl">គេជំពាក់ខ្ញុំសរុប</div>
            <div class="dash__vals">
              @for (v of dashVals(dashKhr()!.totalPeopleOweMe, dashUsd()!.totalPeopleOweMe); track v.currency) {
                <div class="dash__val">{{ formatMoney(v) }}</div>
              }
            </div>
          </div>
          <div class="dash__card dash__card--expense">
            <div class="dash__lbl">ខ្ញុំជំពាក់គេសរុប</div>
            <div class="dash__vals">
              @for (v of dashVals(dashKhr()!.totalIOweOthers, dashUsd()!.totalIOweOthers); track v.currency) {
                <div class="dash__val">{{ formatMoney(v) }}</div>
              }
            </div>
          </div>
          <div class="dash__card">
            <div class="dash__lbl">ប្រមូលបានខែនេះ</div>
            <div class="dash__vals">
              @for (v of dashVals(dashKhr()!.collectedThisMonth, dashUsd()!.collectedThisMonth); track v.currency) {
                <div class="dash__val">{{ formatMoney(v) }}</div>
              }
            </div>
          </div>
          <div class="dash__card dash__card--danger">
            <div class="dash__lbl">បំណុលហួសកំណត់</div>
            <div class="dash__vals">
              @for (v of dashVals(dashKhr()!.overdueDebts, dashUsd()!.overdueDebts); track v.currency) {
                <div class="dash__val">{{ formatMoney(v) }}</div>
              }
            </div>
          </div>
        </div>
      </div>
    }

    <div class="seg">
      <button class="seg__b" [class.seg__b--on]="dir() === 'Receivable'" (click)="dir.set('Receivable')">គេជំពាក់ខ្ញុំ</button>
      <button class="seg__b" [class.seg__b--on2]="dir() === 'Payable'" (click)="dir.set('Payable')">ខ្ញុំជំពាក់គេ</button>
      <button class="seg__b" [class.seg__b--on3]="dir() === 'Shame'" (click)="dir.set('Shame')">បញ្ជីខ្មៅ</button>
    </div>

    @if (loading()) {
      <p class="muted">កំពុងផ្ទុក…</p>
    } @else if (filtered().length === 0) {
      <div class="empty">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" width="40" height="40"><path d="M20 21v-2a4 4 0 00-4-4H8a4 4 0 00-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>
        <p>{{ dir() === 'Shame' ? 'គ្មាននរណាម្នាក់ចូលបញ្ជីខ្មៅទេ' : 'មិនទាន់មានទិន្នន័យ' }}</p>
        @if (dir() !== 'Shame') {
          <button class="btn btn--primary empty__cta" (click)="add()">+ បង្កើតបំណុល</button>
        }
      </div>
    } @else {
      <div class="list">
        @for (d of filtered(); track d.id) {
          <button class="row hairline-b" (click)="open(d)">
            <div class="row__avatar" [class.row__avatar--income]="dir() === 'Receivable'" [class.row__avatar--expense]="dir() === 'Payable'">
              {{ initials(d.personName) }}
            </div>
            <div class="row__main">
              <div class="row__name">
                {{ d.personName }}
              </div>
              <div class="row__sub">
                <span class="status status--{{ d.status.toLowerCase() }}">{{ statusKh(d.status) }}</span>
                @if (d.dueDate) { <span class="dot">·</span><span>ផុត {{ d.dueDate | date:'d MMM' }}</span> }
                @if (dir() === 'Receivable' && d.remaining.amountMinor > 0) {
                  <span class="dot">·</span>
                  @if (d.debtorLinked) {
                    <span class="conn conn--on">
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" width="11" height="11"><path d="M18 8A6 6 0 006 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 01-3.46 0"/></svg>
                      ស្វ័យរំលឹក
                    </span>
                  } @else {
                    <span class="conn">
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" width="11" height="11"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>
                      មិនបានភ្ជាប់
                    </span>
                  }
                }
              </div>
            </div>
            <div class="row__right">
              <div class="row__amt money" [class.money--income]="dir() === 'Receivable'" [class.money--expense]="dir() === 'Payable'" [class.money--shame]="dir() === 'Shame'">
                {{ formatMoney(d.remaining) }}
              </div>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" width="16" height="16" class="row__chevron"><polyline points="9 18 15 12 9 6"/></svg>
            </div>
            @if (dir() === 'Receivable' && d.remaining.amountMinor > 0) {
              <span class="row__qr" role="button" tabindex="0" aria-label="ទារលុយ KHQR"
                (click)="requestPay($event, d)" (keydown.enter)="requestPay($event, d)">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" width="17" height="17"><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><path d="M14 14h3v3h-3z"/><path d="M21 14v.01M21 21v.01M17 21h4v-4"/></svg>
              </span>
            }
          </button>
        }
      </div>
    }

    <!-- FAB removed: the tabbar already has a centered + and the empty state has its own CTA. -->
    @if (!loading() && filtered().length > 0) {
      <button class="new-btn" (click)="add()">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" width="18" height="18"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
        បំណុលថ្មី
      </button>
    }
  `,
  styles: [`
    :host { display:block; padding:var(--space-4); max-width:600px; margin:0 auto; width:100%; }

    .dh { display:flex; align-items:center; justify-content:space-between; margin-bottom:var(--space-4); }
    .dh__t { font-size:22px; font-weight:600; }
    .dh__tontine {
      display:inline-flex; align-items:center; gap:5px; font-family:var(--font-app);
      font-size:13px; font-weight:500; color:var(--accent); cursor:pointer;
      background:var(--accent-soft); border:none; border-radius:99px; padding:7px 13px;
    }
    .dh__tontine:active { transform:scale(0.96); }
    .empty__cta { width:auto; padding:11px 18px; margin-top:var(--space-2); }

    .dash { margin-bottom:var(--space-4); }
    .dash__grid { display:grid; grid-template-columns:1fr 1fr; gap:var(--space-3); }
    .dash__card { background:var(--surface); border:0.5px solid var(--hairline); border-radius:var(--radius-md); padding:var(--space-3) var(--space-4); display:flex; flex-direction:column; gap:4px; }
    .dash__card--income .dash__val { color:var(--success); }
    .dash__card--expense .dash__val { color:var(--danger); }
    .dash__card--danger .dash__val { color:var(--danger); }
    .dash__lbl { font-size:12px; color:var(--text-muted); font-weight:500; font-family:var(--font-app); }
    .dash__vals { display:flex; flex-direction:column; gap:2px; margin-top:2px; }
    .dash__val { font-size:15px; font-weight:600; font-variant-numeric:tabular-nums; letter-spacing:-0.01em; }

    /* Three equal-width tabs, no dots — labels share the row evenly and never
       clip. Active tab is conveyed by its soft-colored background + text. */
    .seg {
      display:flex; background:var(--surface); border:0.5px solid var(--hairline);
      border-radius:12px; padding:4px; margin-bottom:var(--space-4); gap:4px;
    }
    .seg__b {
      flex:1 1 0; min-width:0; border:none; background:transparent; color:var(--text-muted);
      padding:9px 4px; border-radius:9px; font-weight:500; cursor:pointer; font-family:var(--font-app);
      font-size:12.5px; line-height:1.4; white-space:nowrap; text-align:center;
      transition:background 0.15s, color 0.15s;
    }
    .seg__b--on { background:var(--success-soft); color:var(--success); }
    .seg__b--on2 { background:var(--danger-soft); color:var(--danger); }
    .seg__b--on3 { background:var(--surface-2, var(--bg)); color:var(--text); }

    .muted { color:var(--text-muted); font-size:14px; }

    .empty {
      display:flex; flex-direction:column; align-items:center; gap:var(--space-3);
      padding:var(--space-6); color:var(--text-muted); text-align:center; font-size:15px; line-height:1.7;
      background:var(--surface); border:0.5px solid var(--hairline); border-radius:var(--radius-lg);
    }

    .list { background:var(--surface); border-radius:var(--radius-md); overflow:hidden; }
    .row {
      display:flex; align-items:center; gap:var(--space-3); padding:13px var(--space-4);
      width:100%; border:none; border-bottom:0.5px solid var(--hairline); background:transparent;
      text-align:left; cursor:pointer; font-family:var(--font-app);
      transition:background 0.1s;
    }
    .row:last-child { border-bottom:none; }
    .row:active { background:var(--bg); }

    .row__avatar {
      width:40px; height:40px; border-radius:50%; flex-shrink:0;
      display:flex; align-items:center; justify-content:center;
      font-size:14px; font-weight:600; letter-spacing:-0.02em;
    }
    .row__avatar--income { background:var(--success-soft); color:var(--success); }
    .row__avatar--expense { background:var(--danger-soft); color:var(--danger); }

    .row__main { flex:1; min-width:0; }
    .row__name { font-weight:500; color:var(--text); font-size:14px; }
    .row__sub { color:var(--text-muted); font-size:12px; display:flex; align-items:center; gap:4px; flex-wrap:wrap; }
    .dot { opacity:0.4; }

    .status { font-size:11.5px; font-weight:500; }
    .status--paid { color:var(--success); }
    .status--partial { color:var(--accent); }
    .status--pending { color:var(--text-muted); }
    .status--overdue { color:var(--danger); }
    .status--cancelled { color:var(--text-muted); text-decoration:line-through; }
    
    .risk { font-size:11px; font-weight:500; border-radius:4px; padding:1px 5px; }
    .risk--high { background:var(--danger-soft); color:var(--danger); }

    /* Single connection-state chip (replaces the old stack of reminder badges). */
    .conn { display:inline-flex; align-items:center; gap:3px; font-size:11px; font-weight:500; color:var(--text-tertiary); }
    .conn--on { color:var(--success); }

    .trust-badge { display: inline-flex; align-items: center; gap: 3px; font-size: 10.5px; font-weight: 600; padding: 2px 5px; border-radius: 99px; margin-left: 6px; vertical-align: middle; }
    .trust-badge--good { background: var(--success-soft); color: var(--success); }
    .trust-badge--warn { background: var(--warning-soft); color: var(--warning); }
    .trust-badge--bad { background: var(--danger-soft); color: var(--danger); }

    .row__right { display:flex; align-items:center; gap:4px; }
    .row__amt { font-size:15px; font-weight:600; }
    .money--shame { color:var(--danger); }
    .row__chevron { color:var(--text-muted); opacity:0.5; }
    /* One-tap KHQR shortcut on receivable rows (span, not button — rows are buttons) */
    .row__qr {
      display:flex; align-items:center; justify-content:center; flex-shrink:0;
      width:34px; height:34px; margin-left:var(--space-2); border-radius:10px;
      background:var(--accent-soft); color:var(--accent); cursor:pointer;
      transition:transform .12s var(--ease-out);
    }
    .row__qr:active { transform:scale(0.92); }

    /* Inline "new debt" pill — replaces the floating FAB so it never overlaps content. */
    .new-btn {
      display:flex; align-items:center; justify-content:center; gap:6px;
      width:100%; margin-top:var(--space-4);
      border:0.5px dashed color-mix(in srgb, var(--accent) 35%, transparent);
      background:var(--accent-soft); color:var(--accent);
      border-radius:var(--radius-md); padding:13px; min-height:48px;
      font-family:var(--font-app); font-weight:500; font-size:14px; cursor:pointer;
      transition:background .15s var(--ease-out), transform .12s var(--ease-out), border-color .15s var(--ease-out);
    }
    .new-btn:active { transform:scale(0.98); background:color-mix(in srgb, var(--accent) 18%, transparent); }
  `],
  imports: [DatePipe],
})
export class DebtsComponent implements OnInit {
  private api = inject(ApiService);
  private router = inject(Router);
  private tg = inject(TelegramService);
  protected prefs = inject(PrefsService);

  protected dir = signal<DebtDirection | 'Shame'>('Receivable');
  protected currency = this.prefs.currency;
  protected loading = signal(true);
  protected busyCollect = signal(false);
  protected debts = signal<DebtDto[]>([]);
  protected formatMoney = formatMoney;
  protected dashKhr = signal<DebtDashboardDto | null>(null);
  protected dashUsd = signal<DebtDashboardDto | null>(null);

  constructor() {
    effect(() => {
      this.api.getDebtDashboard('KHR').subscribe({ next: (dash) => this.dashKhr.set(dash), error: () => {} });
      this.api.getDebtDashboard('USD').subscribe({ next: (dash) => this.dashUsd.set(dash), error: () => {} });
    });
  }

  protected filtered = computed(() => {
    if (this.dir() === 'Shame') {
      return this.debts()
        .filter(d => (d.direction === 'Receivable' || d.direction === 0 as any) && d.remaining.amountMinor > 0 && d.trustScore < 900)
        .sort((a, b) => a.trustScore - b.trustScore);
    }
    return this.debts().filter((d) => {
      const isReceivable = d.direction === 'Receivable' || d.direction === 0 as any;
      const isPayable = d.direction === 'Payable' || d.direction === 1 as any;
      return this.dir() === 'Receivable' ? isReceivable : isPayable;
    });
  });

  ngOnInit(): void {
    this.api.listDebts().subscribe({
      next: (d) => {
        this.debts.set(d);
        this.loading.set(false);
      },
      error: () => this.loading.set(false),
    });
  }

  initials(name: string): string {
    return (name || '?').trim().slice(0, 2).toUpperCase();
  }

  /** Only show currencies with a non-zero value (falls back to the KHR zero when
   * both are empty) — most users are single-currency and the extra "0$" lines
   * doubled the dashboard's height for nothing. */
  dashVals(khr: Money, usd: Money): Money[] {
    const nonZero = [khr, usd].filter(m => m.amountMinor !== 0);
    return nonZero.length > 0 ? nonZero : [khr];
  }

  statusKh(s: string): string {
    if (s === 'Paid') return 'សងរួច';
    if (s === 'Partial') return 'សងខ្លះ';
    if (s === 'Overdue') return 'ហួសកំណត់';
    if (s === 'Cancelled') return 'លុបចោល';
    return 'មិនទាន់សង';
  }

  open(d: DebtDto): void {
    this.router.navigate(['/debts', d.id]);
  }

  /** One-tap "ទារលុយ": jump into the debt with the KHQR already generating. */
  requestPay(event: Event, d: DebtDto): void {
    event.stopPropagation();
    this.router.navigate(['/debts', d.id], { queryParams: { khqr: '1' } });
  }

  remind(d: DebtDto, event: Event): void {
    event.stopPropagation();
    this.api.remindDebt(d.id).subscribe({
      next: (r) => {
        this.tg.haptic();
        // Update local state so it says "Just now" if we had timeago, but here we just update date
        d.lastRemindedAt = new Date().toISOString();
        if (r.channel === 'DebtorTelegram') {
          this.tg.alert(r.message);
        } else if (r.channel === 'OwnerShare') {
           this.shareTextAndPng(r.message, r.khqrPngBase64);
        } else if (r.channel === 'Skipped') {
          this.tg.alert(r.message);
        }
      },
      error: (e) => {
        this.tg.alert(e?.error?.error || 'មិនអាចផ្ញើការរំលឹកបានទេ');
      }
    });
  }

  async collectAll(): Promise<void> {
    if (!(await this.tg.confirm('តើអ្នកពិតជាចង់ផ្ញើសាររំលឹកទៅកាន់អ្នកជំពាក់ទាំងអស់មែនទេ?'))) return;
    this.busyCollect.set(true);
    this.api.collectAllDebts().subscribe({
      next: (res) => {
        this.busyCollect.set(false);
        this.tg.haptic();
        this.tg.alert(res.message);
        // Refresh the list to update "Just now" dots
        this.api.listDebts().subscribe({
          next: (d) => this.debts.set(d),
          error: () => { /* non-fatal refresh */ },
        });
      },
      error: (e) => {
        this.busyCollect.set(false);
        this.tg.alert(e?.error?.error || 'មានបញ្ហាក្នុងការផ្ញើសាររំលឹក');
      }
    });
  }

  add(): void {
    this.router.navigateByUrl('/debts/new');
  }

  private async pngToFile(base64: string): Promise<File | null> {
    try {
      const res = await fetch(`data:image/png;base64,${base64}`);
      const blob = await res.blob();
      return new File([blob], 'khqr.png', { type: 'image/png' });
    } catch { return null; }
  }

  async shareTextAndPng(text: string, pngBase64?: string | null): Promise<void> {
    try {
      const file = pngBase64 ? await this.pngToFile(pngBase64) : null;
      const nav = navigator as Navigator & { canShare?: (d: unknown) => boolean };
      if (file && nav.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], text });
        return;
      }
      if (navigator.share) {
        await navigator.share({ text });
        return;
      }
    } catch {
      /* fall through to copy */
    }
    if (navigator.clipboard) {
      await navigator.clipboard.writeText(text);
      this.tg.alert('បានចម្លងតំណទៅក្ដារតម្រៀប (Clipboard)');
    } else {
      this.tg.alert(text);
    }
  }

  goTontine(): void {
    this.router.navigateByUrl('/tontine');
  }
}
