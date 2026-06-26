import { Component, OnInit, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { ApiService } from '../../core/api.service';
import { TelegramService } from '../../core/telegram.service';
import { Currency, DebtDirection, PersonDto } from '../../core/models';
import { toMinor } from '../../core/money';
import { of, switchMap } from 'rxjs';

@Component({
  selector: 'app-debt-new',
  imports: [FormsModule],
  template: `
    <div class="app-bar">
      <button class="icon-btn" (click)="back()" aria-label="back">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" width="20" height="20"><polyline points="15 18 9 12 15 6"/></svg>
      </button>
      <span class="app-bar__title">បំណុលថ្មី</span>
    </div>

    <!-- direction -->
    <div class="seg">
      <button class="seg__b" [class.seg__b--income]="dir() === 'Receivable'" (click)="dir.set('Receivable')">គេជំពាក់ខ្ញុំ</button>
      <button class="seg__b" [class.seg__b--expense]="dir() === 'Payable'" (click)="dir.set('Payable')">ខ្ញុំជំពាក់គេ</button>
    </div>

    <!-- amount -->
    <div class="amount-card card">
      <button class="cur-pill" (click)="toggleCurrency()">{{ currency() }}</button>
      <input class="amount__in money" type="number" inputmode="decimal" [(ngModel)]="amount" placeholder="0" />
    </div>

    <!-- person -->
    <h2 class="section-title">មនុស្ស</h2>
    @if (!addingPerson()) {
      <div class="people">
        @for (p of persons(); track p.id) {
          <button class="person" [class.person--on]="personId() === p.id" (click)="personId.set(p.id)">
            <span class="person__av">{{ initials(p.name) }}</span>
            <span class="person__name">{{ p.name }}</span>
          </button>
        }
        <button class="person person--add" (click)="startAddPerson()">
          <span class="person__av person__av--add">+</span>
          <span class="person__name">បន្ថែម</span>
        </button>
      </div>
    } @else {
      <div class="newperson card card--pad">
        <input class="field" [(ngModel)]="newName" placeholder="ឈ្មោះ" />
        <input class="field" [(ngModel)]="newPhone" placeholder="លេខទូរស័ព្ទ (មិនបង្ខំ)" />
        <button class="link" (click)="cancelAddPerson()">ជ្រើសពីបញ្ជី</button>
      </div>
    }

    <h2 class="section-title">ថ្ងៃផុតកំណត់ (មិនបង្ខំ)</h2>
    <input class="field" type="date" [(ngModel)]="dueDate" />

    <h2 class="section-title">កំណត់ចំណាំ</h2>
    <input class="field" [(ngModel)]="note" placeholder="ចំណាំ (មិនបង្ខំ)" />

    @if (err()) { <p class="err">{{ err() }}</p> }

    <button class="btn btn--primary save" [disabled]="!canSave() || busy()" (click)="save()">
      {{ busy() ? 'កំពុងរក្សាទុក…' : 'រក្សាទុក' }}
    </button>
  `,
  styles: [`
    :host { display:block; padding:var(--space-4); }
    .amount-card {
      display:flex; flex-direction:column; align-items:center; gap:var(--space-2);
      padding:var(--space-5); margin-bottom:var(--space-2);
    }
    .cur-pill {
      align-self:flex-start; border:0.5px solid var(--hairline); background:transparent; color:var(--accent);
      padding:4px 12px; border-radius:999px; font-size:13px; font-weight:600; cursor:pointer; font-family:var(--font-app);
    }
    .amount__in {
      font-size:44px; font-weight:600; border:none; outline:none; background:transparent;
      width:100%; text-align:center; color:var(--text); line-height:1.1;
    }
    .people { display:flex; gap:var(--space-3); overflow-x:auto; padding:var(--space-1) 0 var(--space-2); }
    .person {
      display:flex; flex-direction:column; align-items:center; gap:6px; border:none; background:transparent;
      cursor:pointer; font-family:var(--font-app); flex:0 0 auto; width:64px; opacity:.7; transition:opacity .15s;
    }
    .person--on { opacity:1; }
    .person__av {
      width:52px; height:52px; border-radius:50%; display:flex; align-items:center; justify-content:center;
      background:var(--surface); font-weight:600; color:var(--text);
      border:0.5px solid var(--hairline); transition:border-color .15s;
    }
    .person--on .person__av { border-color:var(--accent); }
    .person__av--add { color:var(--accent); font-size:24px; font-weight:400; }
    .person__name {
      font-size:11.5px; color:var(--text); max-width:64px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; text-align:center;
    }
    .newperson { display:flex; flex-direction:column; gap:var(--space-2); }
    .link { align-self:flex-start; background:none; border:none; color:var(--accent); font-size:13px; cursor:pointer; font-family:var(--font-app); padding:0; }
    .err { color:var(--danger); font-size:13px; margin-top:var(--space-2); }
    .save { margin-top:var(--space-5); }
  `],
})
export class DebtNewComponent implements OnInit {
  private api = inject(ApiService);
  private router = inject(Router);
  private tg = inject(TelegramService);

  protected dir = signal<DebtDirection>('Receivable');
  protected currency = signal<Currency>('KHR');
  protected amount = 0;
  protected dueDate = '';
  protected note = '';
  protected persons = signal<PersonDto[]>([]);
  protected personId = signal<number | null>(null);
  protected addingPerson = signal(false);
  protected newName = '';
  protected newPhone = '';
  protected busy = signal(false);
  protected err = signal<string | null>(null);

  // Plain method (not `computed`) so Angular CD re-evaluates whenever the
  // ngModel-bound `amount` / `newName` properties change. A `computed` reading
  // a non-signal never re-runs — that's why the Save button stayed disabled.
  protected canSave(): boolean {
    if (Number(this.amount) <= 0) return false;
    return this.addingPerson()
      ? this.newName.trim().length > 0
      : this.personId() !== null;
  }

  ngOnInit(): void {
    this.api.listPersons().subscribe((ps) => {
      this.persons.set(ps);
      if (ps.length === 0) this.addingPerson.set(true);
    });
  }

  initials(name: string): string { return (name || '?').trim().slice(0, 2).toUpperCase(); }
  toggleCurrency(): void { this.currency.set(this.currency() === 'KHR' ? 'USD' : 'KHR'); }
  startAddPerson(): void { this.addingPerson.set(true); this.personId.set(null); }
  cancelAddPerson(): void { this.addingPerson.set(false); }
  back(): void { this.router.navigateByUrl('/debts'); }

  save(): void {
    if (!this.canSave()) return;
    this.busy.set(true);
    this.err.set(null);

    const ensurePerson$ = this.addingPerson()
      ? this.api.createPerson({ name: this.newName.trim(), phone: this.newPhone.trim() || null })
      : of(this.persons().find((p) => p.id === this.personId())!);

    ensurePerson$.pipe(
      switchMap((person) => this.api.createDebt({
        personId: person.id,
        direction: this.dir(),
        principalMinor: toMinor(this.amount, this.currency()),
        currency: this.currency(),
        dueDate: this.dueDate ? new Date(this.dueDate).toISOString() : null,
        note: this.note.trim() || null,
      })),
    ).subscribe({
      next: (debt) => { this.tg.haptic(); this.router.navigate(['/debts', debt.id]); },
      error: (e) => { this.busy.set(false); this.err.set(this.saveError(e)); },
    });
  }

  private saveError(e: { status?: number; error?: { error?: string } }): string {
    if (e?.error?.error) return e.error.error;
    const s = e?.status ?? 0;
    if (s === 401) return 'សូមចូលប្រើឡើងវិញ (401)';
    if (s === 0) return 'ភ្ជាប់ម៉ាស៊ីនមេមិនបាន (network)';
    return `រក្សាទុកមិនបាន (${s})`;
  }
}
