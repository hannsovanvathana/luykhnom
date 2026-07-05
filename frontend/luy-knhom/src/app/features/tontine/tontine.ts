import { Component, OnInit, inject, signal, ChangeDetectionStrategy } from '@angular/core';
import { Router } from '@angular/router';
import { DatePipe } from '@angular/common';
import { ApiService } from '../../core/api.service';
import { TelegramService } from '../../core/telegram.service';
import { Money, TontineDto } from '../../core/models';
import { formatMinor } from '../../core/money';

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'app-tontine',
  imports: [DatePipe],
  template: `
    <div class="app-bar">
      <button class="icon-btn" (click)="back()" aria-label="back">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" width="20" height="20"><polyline points="15 18 9 12 15 6"/></svg>
      </button>
      <span class="app-bar__title">ឆេតៀម</span>
      <button class="icon-btn" (click)="openNew()" aria-label="new">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" width="20" height="20"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
      </button>
    </div>

    @if (loading()) {
      <p class="muted">កំពុងផ្ទុក…</p>
    } @else if (tontines().length === 0) {
      <div class="empty">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" width="40" height="40"><circle cx="9" cy="9" r="3"/><circle cx="15" cy="15" r="3"/><path d="M3.6 9a9 9 0 0114.8-3.2M20.4 15A9 9 0 015.6 18.2"/></svg>
        <p>មិនទាន់មានក្រុមឆេតៀមទេ</p>
        <button class="btn btn--primary empty__cta" (click)="openNew()">បង្កើតឆេតៀម</button>
      </div>
    } @else {
      <div class="list">
        @for (t of tontines(); track t.id) {
          <div class="tcard">
            <div class="tcard__top">
              <span class="tcard__title">{{ t.name }}</span>
              <button class="tcard__del" (click)="remove(t)" aria-label="delete">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" width="17" height="17"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 01-2 2H8a2 2 0 01-2-2L5 6m3 0V4a2 2 0 012-2h4a2 2 0 012 2v2"/></svg>
              </button>
            </div>

            <div class="tcard__pot">ប្រាក់ក្នុងមួយវេន៖ <strong class="money">{{ fmt(t.potPerRound) }}</strong></div>

            @if (t.isComplete) {
              <div class="tcard__done">បានបញ្ចប់គ្រប់វេនទាំងអស់ហើយ</div>
            } @else {
              <div class="tcard__next">
                វេនទី {{ t.currentRound }}/{{ t.memberCount }} · ដល់វេន <strong>{{ t.nextRecipient }}</strong>
                @if (t.nextDueDate) { <span class="tcard__due">{{ t.nextDueDate | date:'d MMM' }}</span> }
              </div>
            }

            <div class="tcard__bar"><div class="tcard__fill" [style.width.%]="progress(t)"></div></div>

            <div class="tmembers">
              @for (m of t.members; track m.id) {
                <span class="tmember"
                  [class.tmember--paid]="m.hasReceivedPayout"
                  [class.tmember--next]="!t.isComplete && m.payoutOrder === t.currentRound">
                  {{ m.payoutOrder }}. {{ m.name }}
                  @if (m.hasReceivedPayout) {
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" width="11" height="11"><polyline points="20 6 9 17 4 12"/></svg>
                  }
                </span>
              }
            </div>

            @if (!t.isComplete) {
              <button class="btn btn--primary tcard__adv" (click)="advance(t)" [disabled]="busy()">
                {{ t.nextRecipient }} បានទទួលរួច → វេនបន្ទាប់
              </button>
            }
          </div>
        }
      </div>
    }
  `,
  styles: [`
    :host { display:block; padding:var(--space-4); max-width:600px; margin:0 auto; width:100%; }
    .muted { color:var(--text-muted); font-size:14px; padding:var(--space-4) 0; text-align:center; }
    .empty__cta { width:auto; padding:11px 18px; margin-top:var(--space-2); }

    .list { display:flex; flex-direction:column; gap:var(--space-3); }
    .tcard { background:var(--surface); border:0.5px solid var(--hairline); border-radius:var(--radius-lg); padding:var(--space-4); }
    .tcard__top { display:flex; align-items:center; justify-content:space-between; margin-bottom:var(--space-2); }
    .tcard__title { font-size:16px; font-weight:600; }
    .tcard__del { background:none; border:none; color:var(--text-muted); cursor:pointer; padding:4px; display:flex; }
    .tcard__del:active { color:var(--danger); }
    .tcard__pot { font-size:13px; color:var(--text-muted); margin-bottom:var(--space-2); }
    .tcard__pot .money { color:var(--text); font-weight:600; }
    .tcard__next { font-size:13px; color:var(--text); margin-bottom:var(--space-2); }
    .tcard__due { color:var(--text-muted); font-size:12px; margin-left:4px; }
    .tcard__done { font-size:13px; color:var(--success); font-weight:500; margin-bottom:var(--space-2); }

    .tcard__bar { height:6px; background:var(--bg); border-radius:99px; overflow:hidden; margin-bottom:var(--space-3); }
    .tcard__fill { height:100%; background:var(--accent); border-radius:99px; transition:width .4s ease; }

    .tmembers { display:flex; flex-wrap:wrap; gap:6px; margin-bottom:var(--space-3); }
    .tmember {
      display:inline-flex; align-items:center; gap:4px;
      font-size:12px; padding:4px 9px; border-radius:99px;
      background:var(--bg); color:var(--text-muted); border:0.5px solid var(--hairline);
    }
    .tmember--paid { color:var(--success); border-color:var(--success-soft); background:var(--success-soft); }
    .tmember--next { color:var(--accent); border-color:var(--accent); font-weight:600; }
    .tcard__adv { margin-top:2px; }

    .form-group { margin-bottom:var(--space-3); }
    .form-group label { display:block; font-size:12.5px; color:var(--text-muted); margin-bottom:var(--space-2); }
    .form-group.two { display:flex; gap:var(--space-3); }
  `],
})
export class TontineComponent implements OnInit {
  private api = inject(ApiService);
  private tg = inject(TelegramService);
  private router = inject(Router);

  protected tontines = signal<TontineDto[]>([]);
  protected loading = signal(true);
  protected busy = signal(false);

  ngOnInit(): void { this.load(); }

  private load(): void {
    this.loading.set(true);
    this.api.listTontines().subscribe({
      next: (res) => { this.tontines.set(res); this.loading.set(false); },
      error: () => this.loading.set(false),
    });
  }

  protected fmt = (m: Money) => formatMinor(m.amountMinor, m.currency);

  protected progress(t: TontineDto): number {
    if (t.memberCount <= 0) return 0;
    return Math.min(100, Math.round(((t.currentRound - 1) / t.memberCount) * 100));
  }

  back(): void {
    this.router.navigateByUrl('/home');
  }

  openNew(): void {
    this.router.navigateByUrl('/tontine/new');
  }

  advance(t: TontineDto): void {
    if (this.busy()) return;
    this.busy.set(true);
    this.api.advanceTontine(t.id).subscribe({
      next: () => { this.busy.set(false); this.tg.haptic(); this.load(); },
      error: () => this.busy.set(false),
    });
  }

  async remove(t: TontineDto): Promise<void> {
    if (!(await this.tg.confirm(`លុបឆេតៀម "${t.name}"?`))) return;
    this.api.deleteTontine(t.id).subscribe({
      next: () => this.load(),
      error: () => { this.tg.alert('លុបមិនបាន'); },
    });
  }
}
