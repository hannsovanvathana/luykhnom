import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';
import {
  CategoryDto, CreateTransaction, DebtDetail, DebtDto, KhqrResult, MonthlySummary,
  NotificationDto, PersonDto, ReminderResult, TransactionDto, TxType, UserDto, GoalDto, CreateGoalDto, UpdateGoalDto,
  TontineDto, CreateTontine, WalletDto, CreateWallet, CreateTransfer, SubscriptionDto, FinancialReportDto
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

  // ---- Categories ----
  listCategories(type?: TxType): Observable<CategoryDto[]> {
    const params: Record<string, string> = {};
    if (type) params['type'] = type;
    return this.http.get<CategoryDto[]>(`${this.base}/categories`, { params });
  }

  // ---- Transactions ----
  listTransactions(month: string): Observable<TransactionDto[]> {
    return this.http.get<TransactionDto[]>(`${this.base}/transactions`, { params: { month } });
  }
  summary(month: string): Observable<MonthlySummary> {
    return this.http.get<MonthlySummary>(`${this.base}/transactions/summary`, { params: { month } });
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
  getDebtDashboard(): Observable<import('./models').DebtDashboardDto> {
    return this.http.get<import('./models').DebtDashboardDto>(`${this.base}/debts/dashboard`);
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

  // ---- KHQR ----
  generateKhqr(debtId: number): Observable<KhqrResult> {
    return this.http.post<KhqrResult>(`${this.base}/debts/${debtId}/khqr`, {});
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
  askAi(question: string): Observable<{ answer: string | null; aiEnabled: boolean }> {
    return this.http.post<{ answer: string | null; aiEnabled: boolean }>(`${this.base}/insights/ask`, { question });
  }
  listSubscriptions(): Observable<SubscriptionDto[]> {
    return this.http.get<SubscriptionDto[]>(`${this.base}/insights/subscriptions`);
  }
  financialReport(): Observable<FinancialReportDto> {
    return this.http.get<FinancialReportDto>(`${this.base}/insights/financial-report`);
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
  createWallet(dto: CreateWallet): Observable<WalletDto> {
    return this.http.post<WalletDto>(`${this.base}/wallets`, dto);
  }
  deleteWallet(id: number): Observable<void> {
    return this.http.delete<void>(`${this.base}/wallets/${id}`);
  }
  createTransfer(dto: CreateTransfer): Observable<unknown> {
    return this.http.post(`${this.base}/wallets/transfer`, dto);
  }
}
