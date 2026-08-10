import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';

import { HistoryComponent } from './history';
import { TransactionDto } from '../../core/models';

describe('HistoryComponent', () => {
  let fixture: ComponentFixture<HistoryComponent>;
  let http: HttpTestingController;

  const openingBalance: TransactionDto = {
    id: 41,
    type: 'Income',
    amount: { amountMinor: 500, currency: 'USD' },
    rateSnapshot: 4100,
    note: 'សមតុល្យដើម',
    occurredAt: new Date().toISOString(),
    createdAt: new Date().toISOString(),
    walletId: null,
    isTransfer: true,
    sourceKind: 'OpeningBalance',
    canEdit: true,
    canDelete: true,
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [HistoryComponent],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents();

    fixture = TestBed.createComponent(HistoryComponent);
    http = TestBed.inject(HttpTestingController);
    fixture.detectChanges();

    http.expectOne((request) => request.url === '/api/transactions').flush([openingBalance]);
    http.expectOne('/api/wallets').flush([]);
    fixture.detectChanges();
  });

  afterEach(() => http.verify());

  it('offers an obvious action menu and deletes an orphaned opening balance', () => {
    const more: HTMLButtonElement = fixture.nativeElement.querySelector('.row__more');
    expect(more).toBeTruthy();
    more.click();
    fixture.detectChanges();

    const deleteAction: HTMLButtonElement = fixture.nativeElement.querySelector('.action-sheet__delete');
    expect(deleteAction.textContent).toContain('លុបប្រតិបត្តិការ');
    deleteAction.click();
    fixture.detectChanges();

    const confirm: HTMLButtonElement = fixture.nativeElement.querySelector('.delete-dialog__confirm');
    expect(confirm).toBeTruthy();
    confirm.click();

    http.expectOne('/api/transactions/41').flush(null, { status: 204, statusText: 'No Content' });
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('.row')).toBeNull();
  });

  it('keeps custom date fields hidden until the user chooses them', () => {
    expect(fixture.nativeElement.querySelector('.date-range')).toBeNull();

    const presetButtons: HTMLButtonElement[] = Array.from(
      fixture.nativeElement.querySelectorAll('.date-presets button'),
    );
    presetButtons[2].click();
    fixture.detectChanges();

    const dates: HTMLInputElement[] = Array.from(
      fixture.nativeElement.querySelectorAll('.date-range input[type="date"]'),
    );
    expect(dates).toHaveLength(2);
    const component = fixture.componentInstance as unknown as {
      dateFrom: () => string;
      dateTo: () => string;
    };
    expect(component.dateFrom()).not.toBe('');
    expect(component.dateTo()).not.toBe('');
  });
});
