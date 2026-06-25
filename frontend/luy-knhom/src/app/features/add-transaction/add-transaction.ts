import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { ApiService } from '../../core/api.service';
import { TelegramService } from '../../core/telegram.service';
import { CategoryDto, Currency, TxType } from '../../core/models';
import { toMinor } from '../../core/money';

@Component({
  selector: 'app-add-transaction',
  imports: [FormsModule],
  template: `
    <header class="ah">
      <button class="ah__back" (click)="back()">‹</button>
      <h1 class="ah__title">បន្ថែមប្រតិបត្តិការ</h1>
      <span style="width:32px"></span>
    </header>

    <div class="seg">
      <button class="seg__b" [class.seg__b--on]="type() === 'Expense'" (click)="setType('Expense')">ចំណាយ</button>
      <button class="seg__b" [class.seg__b--on]="type() === 'Income'" (click)="setType('Income')">ចំណូល</button>
    </div>

    <div class="amount">
      <span class="amount__cur" (click)="toggleCurrency()">{{ currency() }}</span>
      <input class="amount__in money" type="number" inputmode="decimal" [(ngModel)]="amount" placeholder="0" />
    </div>

    <h2 class="lbl">ប្រភេទ</h2>
    <div class="cats">
      @for (c of categories(); track c.id) {
        <button class="cat" [class.cat--on]="categoryId() === c.id" (click)="categoryId.set(c.id)">
          <span class="cat__i">{{ c.icon || '📦' }}</span>
          <span class="cat__n">{{ c.nameKh }}</span>
        </button>
      }
    </div>

    <h2 class="lbl">កំណត់ចំណាំ</h2>
    <input class="field" [(ngModel)]="note" placeholder="ចំណាំ (មិនបង្ខំ)" />

    <h2 class="lbl">កាលបរិច្ឆេទ</h2>
    <input class="field" type="date" [(ngModel)]="date" />

    @if (err()) { <p class="err">{{ err() }}</p> }

    <button class="save" [disabled]="!canSave() || busy()" (click)="save()">
      {{ busy() ? 'កំពុងរក្សាទុក…' : 'រក្សាទុក' }}
    </button>
  `,
  styles: [`
    :host { display:block; padding:var(--space-4); }
    .ah { display:flex; align-items:center; justify-content:space-between; margin-bottom:var(--space-3); }
    .ah__title { font-size:17px; font-weight:600; }
    .ah__back { border:none; background:transparent; font-size:28px; color:var(--accent); cursor:pointer; width:32px; }
    .seg { display:flex; background:var(--surface); border-radius:999px; padding:3px; margin-bottom:var(--space-4); }
    .seg__b { flex:1; border:none; background:transparent; color:var(--text-muted); padding:9px;
      border-radius:999px; font-weight:500; cursor:pointer; }
    .seg__b--on { background:var(--accent); color:var(--accent-text); }
    .amount { display:flex; align-items:center; justify-content:center; gap:var(--space-2);
      background:var(--surface); border-radius:var(--radius-lg); padding:var(--space-5); margin-bottom:var(--space-4); }
    .amount__cur { font-weight:600; color:var(--accent); cursor:pointer; padding:4px 10px;
      border:0.5px solid var(--hairline); border-radius:999px; }
    .amount__in { font-size:40px; font-weight:600; border:none; outline:none; background:transparent;
      width:60%; text-align:right; color:var(--text); }
    .lbl { font-size:13px; color:var(--text-muted); font-weight:500; margin:var(--space-3) 0 var(--space-2); }
    .cats { display:grid; grid-template-columns:repeat(4,1fr); gap:var(--space-2); }
    .cat { display:flex; flex-direction:column; align-items:center; gap:2px; padding:var(--space-2);
      background:var(--surface); border:0.5px solid transparent; border-radius:var(--radius-md); cursor:pointer; }
    .cat--on { border-color:var(--accent); }
    .cat__i { font-size:22px; }
    .cat__n { font-size:11px; line-height:1.4; text-align:center; color:var(--text); }
    .field { width:100%; background:var(--surface); border:0.5px solid var(--hairline);
      border-radius:var(--radius-md); padding:12px var(--space-3); font-size:15px; font-family:var(--font-app); color:var(--text); }
    .err { color:var(--danger); }
    .save { width:100%; margin-top:var(--space-5); background:var(--accent); color:var(--accent-text);
      border:none; border-radius:var(--radius-md); padding:15px; font-size:16px; font-weight:600; cursor:pointer; }
    .save:disabled { opacity:0.5; }
  `],
})
export class AddTransactionComponent implements OnInit {
  private api = inject(ApiService);
  private router = inject(Router);
  private tg = inject(TelegramService);

  protected type = signal<TxType>('Expense');
  protected currency = signal<Currency>('KHR');
  protected amount = 0;
  protected note = '';
  protected date = new Date().toISOString().slice(0, 10);
  protected categoryId = signal<number | null>(null);
  protected allCats = signal<CategoryDto[]>([]);
  protected busy = signal(false);
  protected err = signal<string | null>(null);

  protected categories = computed(() => this.allCats().filter((c) => c.type === this.type()));
  protected canSave = computed(() => this.amount > 0);

  ngOnInit(): void {
    this.api.listCategories().subscribe((cs) => this.allCats.set(cs));
  }

  setType(t: TxType): void {
    this.type.set(t);
    this.categoryId.set(null);
  }
  toggleCurrency(): void {
    this.currency.set(this.currency() === 'KHR' ? 'USD' : 'KHR');
  }
  back(): void {
    this.router.navigateByUrl('/home');
  }

  save(): void {
    if (!this.canSave()) return;
    this.busy.set(true);
    this.err.set(null);
    this.api.createTransaction({
      type: this.type(),
      amountMinor: toMinor(this.amount, this.currency()),
      currency: this.currency(),
      categoryId: this.categoryId(),
      note: this.note || null,
      occurredAt: new Date(this.date).toISOString(),
      rateSnapshot: this.currency() === 'USD' ? 4100 : null,
    }).subscribe({
      next: () => {
        this.tg.haptic();
        this.router.navigateByUrl('/home');
      },
      error: (e) => {
        this.busy.set(false);
        this.err.set(e?.error?.error || 'រក្សាទុកមិនបាន');
      },
    });
  }
}
