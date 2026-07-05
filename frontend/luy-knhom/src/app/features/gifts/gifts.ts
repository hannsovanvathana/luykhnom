import { Component, OnInit, inject, signal, ChangeDetectionStrategy } from '@angular/core';
import { Router } from '@angular/router';
import { ApiService } from '../../core/api.service';
import { TelegramService } from '../../core/telegram.service';
import { Currency, GiftDto, GiftReciprocityDto, SocialEventType } from '../../core/models';
import { formatMinor } from '../../core/money';
import { DatePipe } from '@angular/common';

interface EventOption { value: SocialEventType; label: string; }

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'app-gifts',
  imports: [DatePipe],
  template: `
    <div class="app-bar">
      <button class="icon-btn" type="button" (click)="back()" aria-label="back">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" width="20" height="20"><polyline points="15 18 9 12 15 6"/></svg>
      </button>
      <span class="app-bar__title">គ្រឿងជំនួន</span>
      <button class="icon-btn" type="button" (click)="openNew()" aria-label="new">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" width="20" height="20"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
      </button>
    </div>

    @if (loading()) {
      <p class="empty">កំពុងផ្ទុក…</p>
    } @else {
      <!-- Reciprocity: who you owe socially -->
      @if (reciprocity().length > 0) {
        <h2 class="lbl">តុល្យភាពជំនួន (Reciprocity)</h2>
        <section class="card">
          @for (r of reciprocity(); track r.personId + r.currency) {
            <div class="recip hairline-b">
              <div class="recip__l">
                <span class="recip__name">{{ r.personName }}</span>
                <span class="recip__sub">ឱ្យ {{ fmt(r.givenMinor, r.currency) }} · ទទួល {{ fmt(r.receivedMinor, r.currency) }}</span>
              </div>
              <div class="recip__net" [class.recip__net--owed]="r.netMinor < 0" [class.recip__net--up]="r.netMinor > 0">
                {{ r.netMinor < 0 ? '−' : (r.netMinor > 0 ? '+' : '') }}{{ fmt(absMinor(r.netMinor), r.currency) }}
              </div>
            </div>
          }
          <p class="hint">តម្លៃ​អវិជ្ជមាន​ (ក្រហម) = អ្នកបានឱ្យ​ច្រើនជាងទទួល​មកវិញ។</p>
        </section>
      }

      <h2 class="lbl">ប្រវត្តិជំនួន</h2>
      @if (gifts().length === 0) {
        <div class="empty">
          <p>មិនទាន់មានកំណត់ត្រាជំនួនទេ</p>
          <button class="btn btn--primary empty__cta" (click)="openNew()">បន្ថែមជំនួន</button>
        </div>
      } @else {
        <div class="list">
          @for (g of gifts(); track g.id) {
            <div class="gift hairline-b">
              <div class="gift__l">
                <span class="gift__name">{{ g.personName }}</span>
                <span class="gift__sub">{{ eventLabel(g.eventType) }}{{ g.eventName ? ' · ' + g.eventName : '' }} · {{ g.date | date:'dd MMM yyyy' }}</span>
              </div>
              <div class="gift__r">
                <span class="gift__amt" [class.gift__amt--in]="g.direction === 'Received'" [class.gift__amt--out]="g.direction === 'Given'">
                  {{ g.direction === 'Received' ? '+' : '−' }}{{ fmt(g.amount.amountMinor, g.amount.currency) }}
                </span>
                <button class="gift__del" (click)="remove(g)" aria-label="delete">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" width="16" height="16"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 01-2 2H8a2 2 0 01-2-2L5 6"/><path d="M10 11v6M14 11v6"/></svg>
                </button>
              </div>
            </div>
          }
        </div>
      }
    }
  `,
  styles: [`
    :host { display:block; padding:var(--space-4); max-width:600px; margin:0 auto; width:100%; }
    .lbl { font-size:12.5px; font-weight:600; color:var(--text-muted); margin:var(--space-4) 0 var(--space-2); text-transform:uppercase; letter-spacing:.04em; }
    .card { background:var(--surface); border:0.5px solid var(--hairline); border-radius:var(--radius-lg); padding:0 var(--space-4); }
    .list { display:flex; flex-direction:column; }

    .recip { display:flex; justify-content:space-between; align-items:center; padding:var(--space-3) 0; }
    .recip__l { display:flex; flex-direction:column; gap:2px; }
    .recip__name { font-size:14.5px; font-weight:600; }
    .recip__sub { font-size:12px; color:var(--text-muted); }
    .recip__net { font-size:15px; font-weight:700; font-variant-numeric:tabular-nums; color:var(--text-muted); }
    .recip__net--owed { color:var(--danger); }
    .recip__net--up { color:var(--success); }
    .hint { font-size:11.5px; color:var(--text-muted); padding:var(--space-2) 0 var(--space-3); }

    .gift { display:flex; justify-content:space-between; align-items:center; padding:var(--space-3) 0; }
    .gift__l { display:flex; flex-direction:column; gap:2px; min-width:0; }
    .gift__name { font-size:14.5px; font-weight:600; }
    .gift__sub { font-size:12px; color:var(--text-muted); }
    .gift__r { display:flex; align-items:center; gap:var(--space-3); }
    .gift__amt { font-size:14.5px; font-weight:600; font-variant-numeric:tabular-nums; }
    .gift__amt--in { color:var(--success); }
    .gift__amt--out { color:var(--danger); }
    .gift__del { background:none; border:none; color:var(--text-muted); padding:4px; cursor:pointer; }

    .empty { text-align:center; padding:var(--space-6) 0; color:var(--text-muted); }
    .empty p { margin-bottom:var(--space-3); }
    .empty__cta { width:auto; padding:11px 18px; margin-top:var(--space-2); }
  `]
})
export class GiftsComponent implements OnInit {
  private api = inject(ApiService);
  private tg = inject(TelegramService);
  private router = inject(Router);

  protected gifts = signal<GiftDto[]>([]);
  protected reciprocity = signal<GiftReciprocityDto[]>([]);
  protected loading = signal(true);

  protected eventOptions: EventOption[] = [
    { value: 'Wedding', label: 'មង្គលការ' },
    { value: 'Funeral', label: 'បុណ្យសព' },
    { value: 'Housewarming', label: 'ឡើងផ្ទះ' },
    { value: 'Birthday', label: 'ខួបកំណើត' },
    { value: 'Monk', label: 'បុណ្យ' },
    { value: 'NewYear', label: 'ចូលឆ្នាំ' },
    { value: 'PchumBen', label: 'ភ្ជុំបិណ្ឌ' },
    { value: 'Other', label: 'ផ្សេងៗ' },
  ];

  ngOnInit() { this.load(); }

  load() {
    this.loading.set(true);
    this.api.listGifts().subscribe({
      next: res => {
        this.gifts.set(res);
        this.loading.set(false);
      },
      error: () => this.loading.set(false),
    });
    this.api.giftReciprocity().subscribe({ next: res => this.reciprocity.set(res), error: () => {} });
  }

  fmt(minor: number, cur: Currency) { return formatMinor(minor, cur); }
  absMinor(n: number) { return Math.abs(n); }
  eventLabel(t: SocialEventType) { return this.eventOptions.find(o => o.value === t)?.label ?? t; }

  back() {
    this.router.navigateByUrl('/home');
  }

  openNew() {
    this.router.navigateByUrl('/gifts/new');
  }

  async remove(g: GiftDto) {
    if (!(await this.tg.confirm('តើអ្នកពិតជាចង់លុបមែនទេ?'))) return;
    this.api.deleteGift(g.id).subscribe({
      next: () => this.load(),
      error: () => { this.tg.alert('លុបមិនបាន'); },
    });
  }
}
