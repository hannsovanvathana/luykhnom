import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';
import { ApiService } from '../../core/api.service';
import { TelegramService } from '../../core/telegram.service';
import { CategoryDto, Currency, TxType } from '../../core/models';
import { toMinor } from '../../core/money';
import { categoryIconSvg } from '../../core/category-icon';

@Component({
  selector: 'app-add-transaction',
  imports: [FormsModule],
  template: `
    <header class="ah">
      <button class="ah__back" (click)="back()">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" width="20" height="20"><polyline points="15 18 9 12 15 6"/></svg>
      </button>
      <h1 class="ah__title">{{ editId() ? 'កែប្រតិបត្តិការ' : 'បន្ថែមប្រតិបត្តិការ' }}</h1>
      @if (editId()) {
        <button class="ah__del" (click)="remove()" [disabled]="busy()" aria-label="delete">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" width="20" height="20"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 01-2 2H8a2 2 0 01-2-2L5 6m3 0V4a2 2 0 012-2h4a2 2 0 012 2v2"/></svg>
        </button>
      } @else { <span style="width:36px"></span> }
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
          <span class="cat__ic" [innerHTML]="getIcon(c)"></span>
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
      {{ busy() ? 'កំពុងរក្សាទុក…' : (editId() ? 'រក្សាទុកការកែ' : 'រក្សាទុក') }}
    </button>
  `,
  styles: [`
    :host { display:block; padding:var(--space-4); }

    /* Header */
    .ah { display:flex; align-items:center; justify-content:space-between; margin-bottom:var(--space-4); }
    .ah__title { font-size:17px; font-weight:600; }
    .ah__back, .ah__del {
      display:flex; align-items:center; justify-content:center;
      width:40px; height:40px; border:0.5px solid var(--hairline); background:var(--surface);
      border-radius:50%; color:var(--text); cursor:pointer;
      transition:background .15s ease, transform .12s ease;
    }
    .ah__back:active, .ah__del:active { transform:scale(0.94); background:var(--bg); }
    .ah__del { color:var(--danger); }

    /* Segment control */
    .seg { display:flex; background:var(--bg); border:0.5px solid var(--hairline); border-radius:12px; padding:4px; margin-bottom:var(--space-4); gap:4px; }
    .seg__b {
      flex:1; border:none; background:transparent; color:var(--text-muted); padding:10px;
      border-radius:9px; font-weight:500; cursor:pointer; font-family:var(--font-app);
      font-size:14px; transition:background 0.15s, color 0.15s;
    }
    .seg__b--expense { background:rgba(210,85,63,0.12); color:var(--danger); }
    .seg__b--income { background:rgba(30,158,106,0.12); color:var(--success); }

    /* Amount card */
    .amount-card {
      background:var(--surface); border:0.5px solid var(--hairline);
      border-radius:var(--radius-lg); padding:var(--space-5);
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
      display:flex; flex-direction:column; align-items:center; justify-content:center; gap:6px;
      padding:12px var(--space-2); background:var(--surface);
      border:0.5px solid var(--hairline); border-radius:var(--radius-md); min-height:74px;
      cursor:pointer; font-family:var(--font-app); transition:border-color 0.15s, background 0.15s;
    }
    .cat--on { border-color:var(--accent); background:var(--accent-soft); }
    .cat--on .cat__n { color:var(--accent); }
    .cat--on .cat__ic { color:var(--accent); }
    .cat__ic { display:flex; align-items:center; justify-content:center; color:var(--text-muted); }
    .cat__ic svg { width:22px; height:22px; display:block; }
    .cat__n { font-size:12px; line-height:1.4; text-align:center; color:var(--text); font-weight:500; }

    /* Fields — 16px min to stop iOS focus-zoom */
    .field {
      width:100%; background:var(--surface); border:0.5px solid var(--hairline);
      border-radius:var(--radius-md); padding:13px var(--space-3); min-height:48px;
      font-size:16px; font-family:var(--font-app); color:var(--text); outline:none;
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
  private route = inject(ActivatedRoute);
  private tg = inject(TelegramService);
  private sanitizer = inject(DomSanitizer);

  protected type = signal<TxType>('Expense');
  protected currency = signal<Currency>('KHR');
  protected amount = 0;
  protected note = '';
  protected date = new Date().toISOString().slice(0, 10);
  protected categoryId = signal<number | null>(null);
  protected allCats = signal<CategoryDto[]>([]);
  protected busy = signal(false);
  protected err = signal<string | null>(null);
  protected editId = signal<number | null>(null);

  protected categories = computed(() => this.allCats().filter((c) => c.type === this.type()));

  // Plain method (not `computed`) so Angular CD re-evaluates whenever the
  // ngModel-bound `amount` property changes. A `computed` reading a non-signal
  // never re-runs — that's why the Save button was permanently disabled.
  protected canSave(): boolean { return Number(this.amount) > 0; }

  ngOnInit(): void {
    this.api.listCategories().subscribe((cs) => this.allCats.set(cs));

    const idParam = this.route.snapshot.paramMap.get('id');
    if (idParam) {
      const id = Number(idParam);
      this.editId.set(id);
      this.api.getTransaction(id).subscribe((t) => {
        this.type.set(t.type);
        this.currency.set(t.amount.currency);
        this.amount = t.amount.currency === 'USD' ? t.amount.amountMinor / 100 : t.amount.amountMinor;
        this.note = t.note || '';
        this.date = (t.occurredAt || new Date().toISOString()).slice(0, 10);
        this.categoryId.set(t.categoryId ?? null);
      });
    }
  }

  // bypassSecurityTrustHtml so Angular doesn't strip the inline SVG. Source is
  // hard-coded in category-icon.ts, never user input.
  getIcon(c: CategoryDto): SafeHtml {
    return this.sanitizer.bypassSecurityTrustHtml(categoryIconSvg(c.nameKh, this.type()));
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
    const dto = {
      type: this.type(),
      amountMinor: toMinor(this.amount, this.currency()),
      currency: this.currency(),
      categoryId: this.categoryId(),
      note: this.note || null,
      occurredAt: new Date(this.date).toISOString(),
      rateSnapshot: this.currency() === 'USD' ? 4100 : null,
    };
    const id = this.editId();
    const req$ = id ? this.api.updateTransaction(id, dto) : this.api.createTransaction(dto);
    req$.subscribe({
      next: () => {
        this.tg.haptic();
        this.router.navigateByUrl('/home');
      },
      error: (e) => {
        this.busy.set(false);
        this.err.set(this.saveError(e, 'រក្សាទុកមិនបាន'));
      },
    });
  }

  remove(): void {
    const id = this.editId();
    if (!id || this.busy()) return;
    if (!confirm('លុបប្រតិបត្តិការនេះ?')) return;
    this.busy.set(true);
    this.api.deleteTransaction(id).subscribe({
      next: () => { this.tg.haptic(); this.router.navigateByUrl('/home'); },
      error: (e) => { this.busy.set(false); this.err.set(this.saveError(e, 'លុបមិនបាន')); },
    });
  }

  /** Build a useful error: server message, else a fallback with the HTTP status. */
  private saveError(e: { status?: number; error?: { error?: string } }, fallback: string): string {
    if (e?.error?.error) return e.error.error;
    const s = e?.status ?? 0;
    if (s === 401) return 'សូមចូលប្រើឡើងវិញ (401)'; // session expired — re-login
    if (s === 0) return 'ភ្ជាប់ម៉ាស៊ីនមេមិនបាន (network)';
    return `${fallback} (${s})`;
  }
}
