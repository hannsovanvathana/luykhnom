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
      <button class="ah__back" (click)="back()">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" width="20" height="20"><polyline points="15 18 9 12 15 6"/></svg>
      </button>
      <h1 class="ah__title">បន្ថែមប្រតិបត្តិការ</h1>
      <span style="width:36px"></span>
    </header>

    <div class="seg">
      <button class="seg__b" [class.seg__b--expense]="type() === 'Expense'" (click)="setType('Expense')">ចំណាយ</button>
      <button class="seg__b" [class.seg__b--income]="type() === 'Income'" (click)="setType('Income')">ចំណូល</button>
    </div>

    <div class="amount-card">
      <div class="amount-card__cur-row">
        <button class="cur-pill" (click)="toggleCurrency()">{{ currency() }}</button>
      </div>
      <input class="amount__in money" type="number" inputmode="decimal" [(ngModel)]="amount" placeholder="0" />
    </div>

    <h2 class="lbl">ប្រភេទ</h2>
    <div class="cats">
      @for (c of categories(); track c.id) {
        <button class="cat" [class.cat--on]="categoryId() === c.id" (click)="categoryId.set(c.id)">
          <span class="cat__n">{{ c.nameKh }}</span>
        </button>
      }
    </div>

    <h2 class="lbl">កំណត់ចំណាំ</h2>
    <input class="field" [(ngModel)]="note" placeholder="ចំណាំ (មិនបង្ខំ)" />

    <h2 class="lbl">កាលបរិច្ឆេទ</h2>
    <input class="field" type="date" [(ngModel)]="date" />

    @if (err()) { <p class="err">{{ err() }}</p> }

    <button class="save" [class.save--expense]="type() === 'Expense'" [class.save--income]="type() === 'Income'"
      [disabled]="!canSave() || busy()" (click)="save()">
      {{ busy() ? 'កំពុងរក្សាទុក…' : 'រក្សាទុក' }}
    </button>
  `,
  styles: [`
    :host { display:block; padding:var(--space-4); }

    /* Header */
    .ah { display:flex; align-items:center; justify-content:space-between; margin-bottom:var(--space-4); }
    .ah__title { font-size:17px; font-weight:600; }
    .ah__back {
      display:flex; align-items:center; justify-content:center;
      width:36px; height:36px; border:none; background:var(--surface);
      border-radius:50%; color:var(--text); cursor:pointer;
    }

    /* Segment control */
    .seg { display:flex; background:var(--surface); border-radius:12px; padding:4px; margin-bottom:var(--space-4); gap:4px; }
    .seg__b {
      flex:1; border:none; background:transparent; color:var(--text-muted); padding:10px;
      border-radius:9px; font-weight:500; cursor:pointer; font-family:var(--font-app);
      font-size:14px; transition:background 0.15s, color 0.15s;
    }
    .seg__b--expense { background:rgba(210,85,63,0.12); color:var(--danger); }
    .seg__b--income { background:rgba(30,158,106,0.12); color:var(--success); }

    /* Amount card */
    .amount-card {
      background:var(--surface); border-radius:var(--radius-lg); padding:var(--space-5);
      margin-bottom:var(--space-4); display:flex; flex-direction:column; align-items:center; gap:var(--space-2);
    }
    .amount-card__cur-row { align-self:flex-start; }
    .cur-pill {
      border:0.5px solid var(--hairline); background:transparent; color:var(--accent);
      padding:4px 12px; border-radius:999px; font-size:13px; font-weight:600;
      cursor:pointer; font-family:var(--font-app);
    }
    .amount__in {
      font-size:44px; font-weight:600; border:none; outline:none; background:transparent;
      width:100%; text-align:center; color:var(--text); line-height:1.1;
    }

    /* Labels */
    .lbl { font-size:12.5px; color:var(--text-muted); font-weight:500; margin:var(--space-4) 0 var(--space-2); letter-spacing:0.02em; }

    /* Category grid */
    .cats { display:grid; grid-template-columns:repeat(3,1fr); gap:var(--space-2); }
    .cat {
      display:flex; align-items:center; justify-content:center;
      padding:11px var(--space-2); background:var(--surface);
      border:0.5px solid transparent; border-radius:var(--radius-md);
      cursor:pointer; font-family:var(--font-app); transition:border-color 0.15s;
    }
    .cat--on { border-color:var(--accent); background:rgba(47,109,246,0.06); }
    .cat__n { font-size:12.5px; line-height:1.4; text-align:center; color:var(--text); font-weight:500; }

    /* Fields */
    .field {
      width:100%; background:var(--surface); border:0.5px solid var(--hairline);
      border-radius:var(--radius-md); padding:13px var(--space-3);
      font-size:15px; font-family:var(--font-app); color:var(--text); outline:none;
      transition:border-color 0.15s;
    }
    .field:focus { border-color:var(--accent); }

    .err { color:var(--danger); font-size:13px; margin-top:var(--space-2); }

    .save {
      width:100%; margin-top:var(--space-5); background:var(--accent); color:var(--accent-text);
      border:none; border-radius:var(--radius-md); padding:15px; font-size:15px; font-weight:600;
      cursor:pointer; font-family:var(--font-app); transition:opacity 0.15s;
    }
    .save--expense { background:var(--danger); }
    .save--income { background:var(--success); }
    .save:disabled { opacity:0.45; cursor:not-allowed; }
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
