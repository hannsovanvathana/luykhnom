import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';

import { ApiService } from './api.service';
import { WalletDto, WalletOverviewDto } from './models';

describe('ApiService wallet overview compatibility', () => {
  let api: ApiService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    api = TestBed.inject(ApiService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('uses the exact overview response when the API supports it', () => {
    const overview: WalletOverviewDto = {
      wallets: [],
      cashBalances: [
        { amountMinor: 1200, currency: 'KHR' },
        { amountMinor: 250, currency: 'USD' },
      ],
      unassignedBalances: [
        { amountMinor: 200, currency: 'KHR' },
        { amountMinor: 0, currency: 'USD' },
      ],
    };

    let actual: WalletOverviewDto | undefined;
    api.walletOverview().subscribe((value) => actual = value);

    http.expectOne((request) => request.url.endsWith('/wallets/overview')).flush(overview);
    expect(actual).toEqual(overview);
  });

  it('falls back to wallet balances when an older API returns 405', () => {
    const wallets: WalletDto[] = [
      {
        id: 1,
        name: 'Cash',
        icon: 'cash',
        balances: [
          { amountMinor: 10_000, currency: 'KHR' },
          { amountMinor: 500, currency: 'USD' },
        ],
      },
      {
        id: 2,
        name: 'Bank',
        icon: 'bank',
        balances: [
          { amountMinor: -2_000, currency: 'KHR' },
          { amountMinor: 125, currency: 'USD' },
        ],
      },
      {
        id: 3,
        name: 'Shared',
        icon: 'wallet',
        isShared: true,
        balances: [{ amountMinor: 99_999, currency: 'KHR' }],
      },
    ];

    let actual: WalletOverviewDto | undefined;
    api.walletOverview().subscribe((value) => actual = value);

    http.expectOne((request) => request.url.endsWith('/wallets/overview'))
      .flush(null, { status: 405, statusText: 'Method Not Allowed' });
    http.expectOne((request) => request.url.endsWith('/wallets')).flush(wallets);

    expect(actual).toEqual({
      wallets,
      cashBalances: [
        { amountMinor: 8_000, currency: 'KHR' },
        { amountMinor: 625, currency: 'USD' },
      ],
      unassignedBalances: [
        { amountMinor: 0, currency: 'KHR' },
        { amountMinor: 0, currency: 'USD' },
      ],
    });
  });

  it('does not hide real server failures', () => {
    let status: number | undefined;
    api.walletOverview().subscribe({ error: (error) => status = error.status });

    http.expectOne((request) => request.url.endsWith('/wallets/overview'))
      .flush(null, { status: 500, statusText: 'Server Error' });

    expect(status).toBe(500);
  });
});
