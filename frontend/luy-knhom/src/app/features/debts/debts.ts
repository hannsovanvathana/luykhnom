import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { Router } from '@angular/router';
import { ApiService } from '../../core/api.service';
import { DebtDirection, DebtDto, DebtDashboardDto } from '../../core/models';
import { formatMoney } from '../../core/money';
import { TelegramService } from '../../core/telegram.service';

@Component({
  selector: 'app-debts',
  template: `
    <header class="dh">
      <h1 class="dh__t">បំណុល</h1>
      <div style="display: flex; gap: 8px;">
        <button class="dh__tontine" (click)="collectAll()" [disabled]="busyCollect()">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" width="16" height="16"><polygon points="5 3 19 12 5 21 5 3"/></svg>
          {{ busyCollect() ? 'កំពុងផ្ញើ...' : 'ប្រមូលទាំងអស់' }}
        </button>
        <button class="dh__tontine" (click)="goTontine()">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" width="16" height="16"><circle cx="9" cy="9" r="3"/><circle cx="15" cy="15" r="3"/><path d="M3.6 9a9 9 0 0114.8-3.2M20.4 15A9 9 0 015.6 18.2"/></svg>
          ឆេតៀម
        </button>
      </div>
    </header>

    @if (dashboard()) {
      <div class="dash">
        <div class="dash__grid">
          <div class="dash__card dash__card--income">
            <div class="dash__lbl">គេជំពាក់ខ្ញុំសរុប</div>
            <div class="dash__val">{{ formatMoney(dashboard()!.totalPeopleOweMe) }}</div>
          </div>
          <div class="dash__card dash__card--expense">
            <div class="dash__lbl">ខ្ញុំជំពាក់គេសរុប</div>
            <div class="dash__val">{{ formatMoney(dashboard()!.totalIOweOthers) }}</div>
          </div>
          <div class="dash__card">
            <div class="dash__lbl">ប្រមូលបានខែនេះ</div>
            <div class="dash__val">{{ formatMoney(dashboard()!.collectedThisMonth) }}</div>
          </div>
          <div class="dash__card dash__card--danger">
            <div class="dash__lbl">បំណុលហួសកំណត់</div>
            <div class="dash__val">{{ formatMoney(dashboard()!.overdueDebts) }}</div>
          </div>
        </div>
      </div>
    }

    <div class="seg">
      <button class="seg__b" [class.seg__b--on]="dir() === 'Receivable'" (click)="dir.set('Receivable')">
        <span class="seg__dot seg__dot--income"></span>
        គេជំពាក់ខ្ញុំ
      </button>
      <button class="seg__b" [class.seg__b--on2]="dir() === 'Payable'" (click)="dir.set('Payable')">
        <span class="seg__dot seg__dot--expense"></span>
        ខ្ញុំជំពាក់គេ
      </button>
      <button class="seg__b" [class.seg__b--on3]="dir() === 'Shame'" (click)="dir.set('Shame')">
        <span class="seg__dot" style="background:var(--text)"></span>
        បញ្ជីខ្មៅ
      </button>
    </div>

    @if (loading()) {
      <p class="muted">កំពុងផ្ទុក…</p>
    } @else if (filtered().length === 0) {
      <div class="empty">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" width="40" height="40"><path d="M20 21v-2a4 4 0 00-4-4H8a4 4 0 00-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>
        <p>{{ dir() === 'Shame' ? 'គ្មាននរណាម្នាក់ចូលបញ្ជីខ្មៅទេ 🎉' : 'មិនទាន់មានទិន្នន័យ' }}</p>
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
                <span class="trust-badge" [class.trust-badge--good]="d.trustScore >= 800" [class.trust-badge--warn]="d.trustScore < 800 && d.trustScore >= 500" [class.trust-badge--bad]="d.trustScore < 500">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" width="12" height="12"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>
                  {{ d.trustScore }}
                </span>
              </div>
              <div class="row__sub">
                @if (d.dueDate) { <span>ផុត {{ d.dueDate | date:'d MMM' }}</span><span class="dot">·</span> }
                <span class="status status--{{ d.status.toLowerCase() }}">{{ statusKh(d.status) }}</span>
                @if (d.risk === 'High') {
                  <span class="dot">·</span>
                  <span class="risk risk--high">ហានិភ័យខ្ពស់</span>
                } @else if (d.risk === 'Medium') {
                  <span class="dot">·</span>
                  <span class="risk risk--medium">ហានិភ័យមធ្យម</span>
                }
                @if (dir() === 'Receivable' && d.debtorLinked) {
                  <span class="dot">·</span>
                  <span class="auto-badge">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" width="11" height="11"><path d="M18 8A6 6 0 006 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 01-3.46 0"/></svg>
                    ស្វ័យរំលឹក
                  </span>
                } @else if (dir() === 'Receivable') {
                  <span class="dot">·</span>
                  <span class="auto-badge unlinked-badge clickable-badge" (click)="remind(d, $event)" title="ផ្ញើតំណភ្ជាប់ ➜ បន្ទាប់រំលឹកដោយស្វ័យប្រវត្តិ">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" width="11" height="11"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>
                    ភ្ជាប់ដើម្បីរំលឹក
                  </span>
                }
                @if (d.lastRemindedAt) {
                  <span class="dot">·</span>
                  <span class="auto-badge clickable-badge" style="color:var(--success)" (click)="remind(d, $event)">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" width="11" height="11"><polyline points="20 6 9 17 4 12"/></svg>
                    បានរំលឹករួចហើយ
                  </span>
                }
              </div>
            </div>
            <div class="row__right">
              <div class="row__amt money" [class.money--income]="dir() === 'Receivable'" [class.money--expense]="dir() === 'Payable'" [class.money--shame]="dir() === 'Shame'">
                {{ formatMoney(d.remaining) }}
              </div>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" width="16" height="16" class="row__chevron"><polyline points="9 18 15 12 9 6"/></svg>
            </div>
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
    :host { display:block; padding:var(--space-4); }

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
    .dash__card { background:var(--surface); border-radius:12px; padding:12px; display:flex; flex-direction:column; gap:4px; }
    .dash__card--income .dash__val { color:var(--success); }
    .dash__card--expense .dash__val { color:var(--danger); }
    .dash__card--danger .dash__val { color:var(--danger); }
    .dash__lbl { font-size:12px; color:var(--text-muted); font-weight:500; font-family:var(--font-app); }
    .dash__val { font-size:16px; font-weight:700; font-family:var(--font-mono); }

    .seg {
      display:flex; background:var(--surface); border-radius:12px; padding:4px; margin-bottom:var(--space-4); gap:4px;
      overflow-x: auto; scrollbar-width: none;
    }
    .seg::-webkit-scrollbar { display: none; }
    .seg__b {
      flex:1; min-width: max-content; border:none; background:transparent; color:var(--text-muted); padding:10px 12px;
      border-radius:9px; font-weight:500; cursor:pointer; font-family:var(--font-app); font-size:13px;
      display:flex; align-items:center; justify-content:center; gap:6px;
      transition:background 0.15s, color 0.15s;
    }
    .seg__b--on { background:rgba(30,158,106,0.12); color:var(--success); }
    .seg__b--on2 { background:rgba(210,85,63,0.12); color:var(--danger); }
    .seg__b--on3 { background:rgba(0,0,0,0.1); color:var(--text); }
    .seg__dot { width:7px; height:7px; border-radius:50%; flex-shrink:0; }
    .seg__dot--income { background:var(--success); }
    .seg__dot--expense { background:var(--danger); }

    .muted { color:var(--text-muted); font-size:14px; }

    .empty {
      display:flex; flex-direction:column; align-items:center; gap:var(--space-3);
      padding:var(--space-6); color:var(--text-muted); text-align:center; font-size:14px; line-height:1.7;
      background:var(--surface); border-radius:var(--radius-md);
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
    .row__avatar--income { background:rgba(30,158,106,0.12); color:var(--success); }
    .row__avatar--expense { background:rgba(210,85,63,0.12); color:var(--danger); }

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
    
    .risk { font-size:11px; font-weight:600; border-radius:4px; padding:2px 4px; }
    .risk--high { background:rgba(210,85,63,0.15); color:var(--danger); }
    .risk--medium { background:rgba(240,165,0,0.15); color:#d97706; }

    .trust-badge { display: inline-flex; align-items: center; gap: 3px; font-size: 10.5px; font-weight: 600; padding: 2px 5px; border-radius: 99px; margin-left: 6px; vertical-align: middle; }
    .trust-badge--good { background: rgba(30,158,106,0.1); color: var(--success); }
    .trust-badge--warn { background: rgba(240,165,0,0.1); color: #d97706; }
    .trust-badge--bad { background: rgba(210,85,63,0.1); color: var(--danger); }

    .auto-badge { display:inline-flex; align-items:center; gap:3px; font-size:11px; font-weight:500; color:var(--accent); }
    .auto-badge svg { color:var(--accent); }

    .row__right { display:flex; align-items:center; gap:4px; }
    .row__amt { font-size:15px; font-weight:600; }
    .money--shame { color:var(--danger); }
    .row__chevron { color:var(--text-muted); opacity:0.5; }
    .clickable-badge { cursor:pointer; padding: 2px 4px; border-radius: 4px; transition: background 0.15s; }
    .clickable-badge:active { background: rgba(30,158,106,0.15); }
    .unlinked-badge, .unlinked-badge svg { color: var(--warning); }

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

  protected dir = signal<DebtDirection | 'Shame'>('Receivable');
  protected loading = signal(true);
  protected busyCollect = signal(false);
  protected debts = signal<DebtDto[]>([]);
  protected formatMoney = formatMoney;
  protected dashboard = signal<DebtDashboardDto | null>(null);

  protected filtered = computed(() => {
    if (this.dir() === 'Shame') {
      // Wall of Shame: all debts, but focus on the ones with the lowest trust scores.
      // People who owe us (Receivable) and haven't paid, sorted by TrustScore ascending.
      return this.debts()
        .filter(d => d.direction === 'Receivable' && d.remaining.amountMinor > 0 && d.trustScore < 900)
        .sort((a, b) => a.trustScore - b.trustScore);
    }
    return this.debts().filter((d) => d.direction === this.dir());
  });

  ngOnInit(): void {
    this.api.listDebts().subscribe((d) => {
      this.debts.set(d);
      this.loading.set(false);
    });
    this.api.getDebtDashboard().subscribe((dash) => {
      this.dashboard.set(dash);
    });
  }

  initials(name: string): string {
    return (name || '?').trim().slice(0, 2).toUpperCase();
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
        this.api.listDebts().subscribe(d => this.debts.set(d));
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
