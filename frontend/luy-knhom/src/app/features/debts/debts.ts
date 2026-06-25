import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { Router } from '@angular/router';
import { ApiService } from '../../core/api.service';
import { DebtDirection, DebtDto } from '../../core/models';
import { formatMoney } from '../../core/money';

@Component({
  selector: 'app-debts',
  template: `
    <header class="dh"><h1 class="dh__t">បំណុល</h1></header>

    <div class="seg">
      <button class="seg__b" [class.seg__b--on]="dir() === 'Receivable'" (click)="dir.set('Receivable')">គេជំពាក់ខ្ញុំ</button>
      <button class="seg__b" [class.seg__b--on]="dir() === 'Payable'" (click)="dir.set('Payable')">ខ្ញុំជំពាក់គេ</button>
    </div>

    @if (loading()) {
      <p class="muted">កំពុងផ្ទុក…</p>
    } @else if (filtered().length === 0) {
      <p class="muted">មិនទាន់មានទិន្នន័យ។</p>
    } @else {
      <div class="list">
        @for (d of filtered(); track d.id) {
          <button class="row hairline-b" (click)="open(d)">
            <div class="row__main">
              <div class="row__name">{{ d.personName }}</div>
              <div class="row__sub">
                @if (d.dueDate) { ផុតកំណត់ {{ d.dueDate | date:'d MMM' }} · }
                <span class="pill pill--{{ d.status.toLowerCase() }}">{{ statusKh(d.status) }}</span>
              </div>
            </div>
            <div class="row__amt money" [class.money--income]="dir() === 'Receivable'" [class.money--expense]="dir() === 'Payable'">
              {{ formatMoney(d.remaining) }}
            </div>
          </button>
        }
      </div>
    }
  `,
  styles: [`
    :host { display:block; padding:var(--space-4); }
    .dh__t { font-size:22px; font-weight:600; margin-bottom:var(--space-3); }
    .seg { display:flex; background:var(--surface); border-radius:999px; padding:3px; margin-bottom:var(--space-4); }
    .seg__b { flex:1; border:none; background:transparent; color:var(--text-muted); padding:9px;
      border-radius:999px; font-weight:500; cursor:pointer; font-family:var(--font-app); }
    .seg__b--on { background:var(--accent); color:var(--accent-text); }
    .muted { color:var(--text-muted); }
    .list { background:var(--surface); border-radius:var(--radius-md); overflow:hidden; }
    .row { display:flex; align-items:center; gap:var(--space-3); padding:var(--space-3) var(--space-4);
      width:100%; border:none; border-bottom:0.5px solid var(--hairline); background:transparent;
      text-align:left; cursor:pointer; font-family:var(--font-app); }
    .row:last-child { border-bottom:none; }
    .row__main { flex:1; min-width:0; }
    .row__name { font-weight:500; color:var(--text); }
    .row__sub { color:var(--text-muted); font-size:12px; }
    .row__amt { font-size:16px; font-weight:600; }
    .pill { font-size:11px; padding:1px 8px; border-radius:999px; background:var(--bg); }
    .pill--paid { color:var(--success); }
    .pill--partial { color:var(--accent); }
    .pill--pending { color:var(--text-muted); }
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

  statusKh(s: string): string {
    return s === 'Paid' ? 'សងរួច' : s === 'Partial' ? 'សងខ្លះ' : 'មិនទាន់សង';
  }
  open(d: DebtDto): void {
    this.router.navigate(['/debts', d.id]);
  }
}
