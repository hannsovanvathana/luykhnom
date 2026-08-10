import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpErrorResponse, HttpParams } from '@angular/common/http';
import { catchError, map, Observable, throwError } from 'rxjs';
import { environment } from '../../environments/environment';
import {
  Currency,
  CategoryDto, CreateTransaction, DebtDetail, DebtDto, KhqrResult, MonthlySummary,
  NotificationDto, PersonDto, ReminderResult, TransactionDto, TxType, UserDto, GoalDto, CreateGoalDto, UpdateGoalDto,
  TontineDto, CreateTontine, WalletDto, WalletOverviewDto, WalletActivityDto, CreateWallet, UpdateWallet, CreateTransfer, SubscriptionDto, FinancialReportDto,
  BalanceSheetDto, ProfitAndLossDto, CashFlowProjectionDto, ReceiptParsedResult, TrendsDto,
  GiftDto, CreateGiftDto, GiftReciprocityDto, ProductDto, SaveProduct
} from './models';

@Injectable({ providedIn: 'root' })
export class ApiService {
  private http = inject(HttpClient);
  private base = environment.apiBase;

  // ---- Me / settings ----
  me(): Observable<UserDto> {
    return this.http.get<UserDto>(`${this.base}/me`);
  }
  setBakongAccount(bakongAccountId: string): Observable<UserDto> {
    return this.http.put<UserDto>(`${this.base}/me/bakong-account`, { bakongAccountId });
  }
  setExchangeRate(usdToKhrRate: number): Observable<UserDto> {
    return this.http.put<UserDto>(`${this.base}/me/exchange-rate`, { usdToKhrRate });
  }
  toggleRoastMode(): Observable<UserDto> {
    return this.http.post<UserDto>(`${this.base}/me/toggle-roast`, {});
  }
  getPreferences(): Observable<import('./models').UserPreference> {
    return this.http.get<import('./models').UserPreference>(`${this.base}/me/preferences`);
  }
  updatePreferences(dto: import('./models').UpdateUserPreference): Observable<import('./models').UserPreference> {
    return this.http.put<import('./models').UserPreference>(`${this.base}/me/preferences`, dto);
  }
  /** Effective quick-log presets (saved, else habit-derived — same list as the bot's /quick). */
  getPresets(): Observable<import('./models').Preset[]> {
    return this.http.get<import('./models').Preset[]>(`${this.base}/me/presets`);
  }

  // ---- Categories ----
  listCategories(type?: TxType): Observable<CategoryDto[]> {
    const params: Record<string, string> = {};
    if (type) params['type'] = type;
    return this.http.get<CategoryDto[]>(`${this.base}/categories`, { params });
  }
  /** The category this user usually files a keyword under (learned server-side). */
  suggestCategory(keyword: string, type?: TxType): Observable<{ category: CategoryDto | null }> {
    const params: Record<string, string> = { keyword };
    if (type) params['type'] = type;
    return this.http.get<{ category: CategoryDto | null }>(`${this.base}/categories/suggest`, { params });
  }

  // ---- Transactions ----
  listTransactions(month: string): Observable<TransactionDto[]> {
    return this.http.get<TransactionDto[]>(`${this.base}/transactions`, { params: { month } });
  }
  exportTransactionsCsv(month: string): Observable<Blob> {
    return this.http.get(`${this.base}/transactions/export`, { params: { month }, responseType: 'blob' });
  }
  summary(month: string): Observable<MonthlySummary> {
    return this.http.get<MonthlySummary>(`${this.base}/transactions/summary`, { params: { month } });
  }
  getCashFlowProjection(): Observable<CashFlowProjectionDto> {
    return this.http.get<CashFlowProjectionDto>(`${this.base}/transactions/cashflow`);
  }
  createTransaction(dto: CreateTransaction): Observable<TransactionDto> {
    return this.http.post<TransactionDto>(`${this.base}/transactions`, dto);
  }
  getTransaction(id: number): Observable<TransactionDto> {
    return this.http.get<TransactionDto>(`${this.base}/transactions/${id}`);
  }
  updateTransaction(id: number, dto: CreateTransaction): Observable<TransactionDto> {
    return this.http.put<TransactionDto>(`${this.base}/transactions/${id}`, dto);
  }
  deleteTransaction(id: number): Observable<void> {
    return this.http.delete<void>(`${this.base}/transactions/${id}`);
  }
  scanReceipt(base64Image: string): Observable<CreateTransaction> {
    return this.http.post<CreateTransaction>(`${this.base}/transactions/scan`, { base64Image });
  }

  scanReceiptItems(base64Image: string): Observable<ReceiptParsedResult> {
    return this.http.post<ReceiptParsedResult>(`${this.base}/transactions/scan-items`, { base64Image });
  }
  /** Attach the receipt photo to a transaction (server re-compresses before storing). */
  uploadTransactionImage(id: number, base64Image: string): Observable<void> {
    return this.http.post<void>(`${this.base}/transactions/${id}/image`, { base64Image });
  }
  /** The stored receipt photo, as a blob (404 → error callback when none). */
  getTransactionImage(id: number): Observable<Blob> {
    return this.http.get(`${this.base}/transactions/${id}/image`, { responseType: 'blob' });
  }

  // ---- Products (saved product = photo + fixed price + category) ----
  listProducts(): Observable<ProductDto[]> {
    return this.http.get<ProductDto[]>(`${this.base}/products`);
  }
  createProduct(dto: SaveProduct): Observable<ProductDto> {
    return this.http.post<ProductDto>(`${this.base}/products`, dto);
  }
  updateProduct(id: number, dto: SaveProduct): Observable<ProductDto> {
    return this.http.put<ProductDto>(`${this.base}/products/${id}`, dto);
  }
  deleteProduct(id: number): Observable<void> {
    return this.http.delete<void>(`${this.base}/products/${id}`);
  }
  getProductImage(id: number): Observable<Blob> {
    return this.http.get(`${this.base}/products/${id}/image`, { responseType: 'blob' });
  }
  /** Fetch a product photo by slot index (0 = primary, 1, 2). */
  getProductImageAt(id: number, index: number): Observable<Blob> {
    return this.http.get(`${this.base}/products/${id}/image/${index}`, { responseType: 'blob' });
  }
  /** Enhance a raw product photo to a clean white-background studio image. */
  enhanceProductImage(base64Image: string): Observable<{ base64Image: string }> {
    return this.http.post<{ base64Image: string }>(`${this.base}/products/enhance-image`, { base64Image });
  }
  /** One-tap: log an expense at the product's saved price/category. */
  logProduct(id: number): Observable<TransactionDto> {
    return this.http.post<TransactionDto>(`${this.base}/products/${id}/log`, {});
  }

  // ---- Persons ----
  listPersons(): Observable<PersonDto[]> {
    return this.http.get<PersonDto[]>(`${this.base}/persons`);
  }
  createPerson(p: Partial<PersonDto>): Observable<PersonDto> {
    return this.http.post<PersonDto>(`${this.base}/persons`, p);
  }
  updatePerson(id: number, p: Partial<PersonDto>): Observable<PersonDto> {
    return this.http.put<PersonDto>(`${this.base}/persons/${id}`, p);
  }
  deletePerson(id: number): Observable<void> {
    return this.http.delete<void>(`${this.base}/persons/${id}`);
  }

  // ---- Debts ----
  listDebts(direction?: 'Receivable' | 'Payable'): Observable<DebtDto[]> {
    const params: Record<string, string> = {};
    if (direction) params['direction'] = direction;
    return this.http.get<DebtDto[]>(`${this.base}/debts`, { params });
  }
  getDebt(id: number): Observable<DebtDetail> {
    return this.http.get<DebtDetail>(`${this.base}/debts/${id}`);
  }
  createDebt(dto: {
    personId: number; direction: 'Receivable' | 'Payable';
    principalMinor: number; currency: string; dueDate?: string | null; note?: string | null;
  }): Observable<DebtDto> {
    return this.http.post<DebtDto>(`${this.base}/debts`, dto);
  }
  recordPayment(debtId: number, dto: { amountMinor: number; currency: string; note?: string | null }): Observable<DebtDetail> {
    return this.http.post<DebtDetail>(`${this.base}/debts/${debtId}/payments`, dto);
  }
  updateDebt(debtId: number, dto: {
    direction: 'Receivable' | 'Payable'; principalMinor: number;
    dueDate?: string | null; note?: string | null;
  }): Observable<DebtDetail> {
    return this.http.put<DebtDetail>(`${this.base}/debts/${debtId}`, dto);
  }
  deleteDebt(debtId: number): Observable<void> {
    return this.http.delete<void>(`${this.base}/debts/${debtId}`);
  }
  deletePayment(debtId: number, paymentId: number): Observable<DebtDetail> {
    return this.http.delete<DebtDetail>(`${this.base}/debts/${debtId}/payments/${paymentId}`);
  }
  remindDebt(debtId: number): Observable<ReminderResult> {
    return this.http.post<ReminderResult>(`${this.base}/debts/${debtId}/remind`, {});
  }
  collectAllDebts(): Observable<{ message: string }> {
    return this.http.post<{ message: string }>(`${this.base}/debts/collect-all`, {});
  }
  getDebtDashboard(currency: string = 'KHR'): Observable<import('./models').DebtDashboardDto> {
    return this.http.get<import('./models').DebtDashboardDto>(`${this.base}/debts/dashboard?currency=${currency}`);
  }
  submitProof(debtId: number, dto: { amountMinor: number; currency: string; receiptImageBase64: string; note?: string | null }): Observable<DebtDetail> {
    return this.http.post<DebtDetail>(`${this.base}/debts/${debtId}/proofs`, dto);
  }
  verifyPayment(debtId: number, paymentId: number, dto: { status: import('./models').PaymentVerificationStatus }): Observable<DebtDetail> {
    return this.http.put<DebtDetail>(`${this.base}/debts/${debtId}/payments/${paymentId}/verify`, dto);
  }
  createInstallments(debtId: number, dto: { count: number; intervalDays: number }): Observable<import('./models').DebtDto[]> {
    return this.http.post<import('./models').DebtDto[]>(`${this.base}/debts/${debtId}/installments`, dto);
  }
  writeOffDebt(debtId: number): Observable<DebtDetail> {
    return this.http.post<DebtDetail>(`${this.base}/debts/${debtId}/write-off`, {});
  }

  // ---- KHQR ----
  generateKhqr(debtId: number): Observable<KhqrResult> {
    return this.http.post<KhqrResult>(`${this.base}/debts/${debtId}/khqr`, {});
  }
  /** Standalone "collect money" KHQR. amountMinor 0 → open-amount (payer types it). */
  createKhqr(amountMinor: number, currency: Currency): Observable<KhqrResult> {
    return this.http.post<KhqrResult>(`${this.base}/khqr/generate`, { amountMinor, currency });
  }
  /** Live invoice status — does an on-demand Bakong check + settle server-side. */
  khqrStatus(invoiceId: number): Observable<{ invoiceId: number; status: 'Pending' | 'Paid' | 'Expired' }> {
    return this.http.get<{ invoiceId: number; status: 'Pending' | 'Paid' | 'Expired' }>(
      `${this.base}/khqr/${invoiceId}/status`);
  }
  /** Owner manually confirms a KHQR payment was received (fallback to Bakong auto-confirm). */
  confirmKhqr(invoiceId: number): Observable<{ invoiceId: number; status: 'Pending' | 'Paid' | 'Expired' }> {
    return this.http.post<{ invoiceId: number; status: 'Pending' | 'Paid' | 'Expired' }>(
      `${this.base}/khqr/${invoiceId}/confirm`, {});
  }

  // ---- AI insights ----
  aiSummary(): Observable<{ summary: string | null; aiEnabled: boolean }> {
    return this.http.get<{ summary: string | null; aiEnabled: boolean }>(`${this.base}/insights/ai-summary`);
  }
  listSubscriptions(): Observable<SubscriptionDto[]> {
    return this.http.get<SubscriptionDto[]>(`${this.base}/insights/subscriptions`);
  }
  financialReport(): Observable<FinancialReportDto> {
    return this.http.get<FinancialReportDto>(`${this.base}/insights/financial-report`);
  }
  /** Trailing monthly income/expense per currency (default 6 months, 1–24). */
  trends(months = 6): Observable<TrendsDto> {
    return this.http.get<TrendsDto>(`${this.base}/insights/trends`, { params: { months: String(months) } });
  }

  // ---- Notifications ----
  listNotifications(): Observable<NotificationDto[]> {
    return this.http.get<NotificationDto[]>(`${this.base}/notifications`);
  }
  markNotificationRead(id: number): Observable<void> {
    return this.http.post<void>(`${this.base}/notifications/${id}/read`, {});
  }

  // ---- Goals ----
  listGoals(): Observable<GoalDto[]> {
    return this.http.get<GoalDto[]>(`${this.base}/goals`);
  }
  createGoal(dto: CreateGoalDto): Observable<GoalDto> {
    return this.http.post<GoalDto>(`${this.base}/goals`, dto);
  }
  updateGoal(id: number, dto: UpdateGoalDto): Observable<GoalDto> {
    return this.http.put<GoalDto>(`${this.base}/goals/${id}`, dto);
  }
  deleteGoal(id: number): Observable<void> {
    return this.http.delete<void>(`${this.base}/goals/${id}`);
  }

  // ---- Social gifts (គ្រឿងជំនួន) ----
  listGifts(personId?: number): Observable<GiftDto[]> {
    const params: Record<string, string> = {};
    if (personId != null) params['personId'] = String(personId);
    return this.http.get<GiftDto[]>(`${this.base}/gifts`, { params });
  }
  createGift(dto: CreateGiftDto): Observable<GiftDto> {
    return this.http.post<GiftDto>(`${this.base}/gifts`, dto);
  }
  giftReciprocity(): Observable<GiftReciprocityDto[]> {
    return this.http.get<GiftReciprocityDto[]>(`${this.base}/gifts/reciprocity`);
  }
  deleteGift(id: number): Observable<void> {
    return this.http.delete<void>(`${this.base}/gifts/${id}`);
  }

  // ---- Tontines (ឆេតៀម) ----
  listTontines(): Observable<TontineDto[]> {
    return this.http.get<TontineDto[]>(`${this.base}/tontines`);
  }
  createTontine(dto: CreateTontine): Observable<TontineDto> {
    return this.http.post<TontineDto>(`${this.base}/tontines`, dto);
  }
  advanceTontine(id: number): Observable<TontineDto> {
    return this.http.post<TontineDto>(`${this.base}/tontines/${id}/advance`, {});
  }
  deleteTontine(id: number): Observable<void> {
    return this.http.delete<void>(`${this.base}/tontines/${id}`);
  }

  // ---- Wallets ----
  listWallets(): Observable<WalletDto[]> {
    return this.http.get<WalletDto[]>(`${this.base}/wallets`);
  }
  walletOverview(): Observable<WalletOverviewDto> {
    return this.http.get<WalletOverviewDto>(`${this.base}/wallets/overview`).pipe(
      catchError((error: HttpErrorResponse) => {
        // During a rolling deployment, the frontend can briefly be newer than
        // the API. Older APIs treat "overview" as a wallet id and reply 404/405.
        // Keep the wallet screen usable from the established list endpoint; the
        // exact cash/unassigned breakdown resumes automatically after the API is
        // upgraded and this compatibility branch is no longer used.
        if (error.status !== 404 && error.status !== 405) {
          return throwError(() => error);
        }

        return this.listWallets().pipe(
          map((wallets): WalletOverviewDto => ({
            wallets,
            cashBalances: (['KHR', 'USD'] as Currency[]).map((currency) => ({
              currency,
              amountMinor: wallets
                .filter((wallet) => !wallet.isShared)
                .reduce(
                  (sum, wallet) => sum + (wallet.balances.find((balance) => balance.currency === currency)?.amountMinor ?? 0),
                  0,
                ),
            })),
            unassignedBalances: (['KHR', 'USD'] as Currency[]).map((currency) => ({
              currency,
              amountMinor: 0,
            })),
          })),
        );
      }),
    );
  }
  createWallet(dto: CreateWallet): Observable<WalletDto> {
    return this.http.post<WalletDto>(`${this.base}/wallets`, dto);
  }
  updateWallet(id: number, dto: UpdateWallet): Observable<WalletDto> {
    return this.http.put<WalletDto>(`${this.base}/wallets/${id}`, dto);
  }
  deleteWallet(id: number): Observable<void> {
    return this.http.delete<void>(`${this.base}/wallets/${id}`);
  }
  walletTransactions(id: number): Observable<WalletActivityDto[]> {
    return this.http.get<WalletActivityDto[]>(`${this.base}/wallets/${id}/transactions`);
  }
  createTransfer(dto: CreateTransfer): Observable<unknown> {
    return this.http.post(`${this.base}/wallets/transfer`, dto);
  }

  shareWallet(walletId: number, targetUsername: string): Observable<unknown> {
    return this.http.post(`${this.base}/wallets/${walletId}/share`, { targetUsername });
  }

  // ---- Reports ----
  getBalanceSheet(currency: string = 'KHR'): Observable<BalanceSheetDto> {
    return this.http.get<BalanceSheetDto>(`${this.base}/reports/balance-sheet`, { params: { currency } });
  }
  
  getProfitAndLoss(currency: string = 'KHR', start?: string, end?: string): Observable<ProfitAndLossDto> {
    let p = new HttpParams().set('currency', currency);
    if (start) p = p.set('start', start);
    if (end) p = p.set('end', end);
    return this.http.get<ProfitAndLossDto>(`${this.base}/reports/profit-and-loss`, { params: p });
  }

  getTodaySummary(): Observable<import('./models').TodaySummary> {
    return this.http.get<import('./models').TodaySummary>(`${this.base}/reports/today-summary`);
  }
}
