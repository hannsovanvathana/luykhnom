import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { vi } from 'vitest';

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

  afterEach(() => {
    vi.useRealTimers();
    http.verify();
  });

  it('offers an action menu, hides the row, then commits deletion after the undo window', () => {
    vi.useFakeTimers();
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
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('.row')).toBeNull();
    expect(fixture.nativeElement.querySelector('.undo-toast')).toBeTruthy();
    http.expectNone('/api/transactions/41');

    vi.advanceTimersByTime(5000);

    http.expectOne('/api/transactions/41').flush(null, { status: 204, statusText: 'No Content' });
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('.row')).toBeNull();
  });

  it('restores the transaction when Undo is tapped', () => {
    vi.useFakeTimers();
    const more: HTMLButtonElement = fixture.nativeElement.querySelector('.row__more');
    more.click();
    fixture.detectChanges();
    (fixture.nativeElement.querySelector('.action-sheet__delete') as HTMLButtonElement).click();
    fixture.detectChanges();
    (fixture.nativeElement.querySelector('.delete-dialog__confirm') as HTMLButtonElement).click();
    fixture.detectChanges();

    const undo: HTMLButtonElement = fixture.nativeElement.querySelector('.undo-toast button');
    expect(undo.textContent).toContain('ត្រឡប់វិញ');
    undo.click();
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('.row')).toBeTruthy();
    expect(fixture.nativeElement.querySelector('.undo-toast')).toBeNull();
    vi.advanceTimersByTime(5000);
    http.expectNone('/api/transactions/41');
  });

  it('restores the row when the server rejects deletion', () => {
    vi.useFakeTimers();
    (fixture.nativeElement.querySelector('.row__more') as HTMLButtonElement).click();
    fixture.detectChanges();
    (fixture.nativeElement.querySelector('.action-sheet__delete') as HTMLButtonElement).click();
    fixture.detectChanges();
    (fixture.nativeElement.querySelector('.delete-dialog__confirm') as HTMLButtonElement).click();
    fixture.detectChanges();

    vi.advanceTimersByTime(5000);
    http.expectOne('/api/transactions/41').flush(
      { error: 'Delete failed' },
      { status: 500, statusText: 'Server Error' },
    );
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('.row')).toBeTruthy();
    expect(fixture.nativeElement.querySelector('.action-error').textContent).toContain('Delete failed');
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
