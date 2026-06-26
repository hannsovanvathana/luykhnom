import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { Router } from '@angular/router';
import { ApiService } from '../../core/api.service';
import { DebtDirection, DebtDto } from '../../core/models';
import { formatMoney } from '../../core/money';

@Component({
  selector: 'app-debts',
  template: `
    <header class="dh">
      <h1 class="dh__t">បំណុល</h1>
      <button class="dh__tontine" (click)="goTontine()">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" width="16" height="16"><circle cx="9" cy="9" r="3"/><circle cx="15" cy="15" r="3"/><path d="M3.6 9a9 9 0 0114.8-3.2M20.4 15A9 9 0 015.6 18.2"/></svg>
        ឆេតៀម
      </button>
    </header>

    <div class="seg">
      <button class="seg__b" [class.seg__b--on]="dir() === 'Receivable'" (click)="dir.set('Receivable')">
        <span class="seg__dot seg__dot--income"></span>
        គេជំពាក់ខ្ញុំ
      </button>
      <button class="seg__b" [class.seg__b--on2]="dir() === 'Payable'" (click)="dir.set('Payable')">
        <span class="seg__dot seg__dot--expense"></span>
        ខ្ញុំជំពាក់គេ
      </button>
    </div>

    @if (loading()) {
      <p class="muted">កំពុងផ្ទុក…</p>
    } @else if (filtered().length === 0) {
      <div class="empty">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" width="40" height="40"><path d="M20 21v-2a4 4 0 00-4-4H8a4 4 0 00-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>
        <p>មិនទាន់មានទិន្នន័យ</p>
        <button class="btn btn--primary empty__cta" (click)="add()">+ បង្កើតបំណុល</button>
      </div>
    } @else {
      <div class="list">
        @for (d of filtered(); track d.id) {
          <button class="row hairline-b" (click)="open(d)">
            <div class="row__avatar" [class.row__avatar--income]="dir() === 'Receivable'" [class.row__avatar--expense]="dir() === 'Payable'">
              {{ initials(d.personName) }}
            </div>
            <div class="row__main">
              <div class="row__name">{{ d.personName }}</div>
              <div class="row__sub">
                @if (d.dueDate) { <span>ផុត {{ d.dueDate | date:'d MMM' }}</span><span class="dot">·</span> }
                <span class="status status--{{ d.status.toLowerCase() }}">{{ statusKh(d.status) }}</span>
                @if (dir() === 'Receivable' && d.debtorLinked) {
                  <span class="dot">·</span>
                  <span class="auto-badge">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" width="11" height="11"><path d="M18 8A6 6 0 006 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 01-3.46 0"/></svg>
                    ស្វ័យរំលឹក
                  </span>
                }
              </div>
            </div>
            <div class="row__right">
              <div class="row__amt money" [class.money--income]="dir() === 'Receivable'" [class.money--expense]="dir() === 'Payable'">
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

    .seg {
      display:flex; background:var(--surface); border-radius:12px; padding:4px; margin-bottom:var(--space-4); gap:4px;
    }
    .seg__b {
      flex:1; border:none; background:transparent; color:var(--text-muted); padding:10px;
      border-radius:9px; font-weight:500; cursor:pointer; font-family:var(--font-app); font-size:14px;
      display:flex; align-items:center; justify-content:center; gap:6px;
      transition:background 0.15s, color 0.15s;
    }
    .seg__b--on { background:rgba(30,158,106,0.12); color:var(--success); }
    .seg__b--on2 { background:rgba(210,85,63,0.12); color:var(--danger); }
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
    .auto-badge { display:inline-flex; align-items:center; gap:3px; font-size:11px; font-weight:500; color:var(--accent); }
    .auto-badge svg { color:var(--accent); }

    .row__right { display:flex; align-items:center; gap:4px; }
    .row__amt { font-size:15px; font-weight:600; }
    .row__chevron { color:var(--text-muted); opacity:0.5; }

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

  protected dir = signal<DebtDirection>('Receivable');
  protected loading = signal(true);
  protected debts = signal<DebtDto[]>([]);
  protected formatMoney = formatMoney;

  protected filtered = computed(() => this.debts().filter((d) => d.direction === this.dir()));

  ngOnInit(): void {
    this.api.listDebts().subscribe((d) => {
      this.debts.set(d);
      this.loading.set(false);
    });
  }

  initials(name: string): string {
    return (name || '?').trim().slice(0, 2).toUpperCase();
  }

  statusKh(s: string): string {
    return s === 'Paid' ? 'សងរួច' : s === 'Partial' ? 'សងខ្លះ' : 'មិនទាន់សង';
  }

  open(d: DebtDto): void {
    this.router.navigate(['/debts', d.id]);
  }

  add(): void {
    this.router.navigateByUrl('/debts/new');
  }

  goTontine(): void {
    this.router.navigateByUrl('/tontine');
  }
}
