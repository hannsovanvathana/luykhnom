export type Currency = 'KHR' | 'USD';
export type TxType = 'Income' | 'Expense';
export type DebtDirection = 'Receivable' | 'Payable';
export type DebtStatus = 'Pending' | 'Partial' | 'Paid' | 'Overdue' | 'Cancelled';
export type RiskLevel = 'Low' | 'Medium' | 'High';
export type PaymentVerificationStatus = 'Pending' | 'Approved' | 'Rejected';

export interface Money {
  amountMinor: number;
  currency: Currency;
}

export interface CategoryDto {
  id: number;
  nameKh: string;
  nameEn: string;
  type: TxType;
  icon?: string | null;
}

export interface UserDto {
  id: number;
  displayName: string;
  username?: string | null;
  bakongAccountId?: string | null;
}

export interface AuthResponse {
  token: string;
  user: UserDto;
}

export interface TransactionDto {
  id: number;
  type: TxType;
  amount: Money;
  rateSnapshot: number;
  categoryId?: number | null;
  categoryNameKh?: string | null;
  categoryNameEn?: string | null;
  categoryIcon?: string | null;
  note?: string | null;
  occurredAt: string;
  createdAt: string;
  walletId?: number | null;
}

export interface CreateTransaction {
  type: TxType;
  amountMinor: number;
  currency: Currency;
  categoryId?: number | null;
  note?: string | null;
  occurredAt?: string | null;
  rateSnapshot?: number | null;
  walletId?: number | null;
}

export interface WalletDto {
  id: number;
  name: string;
  icon: string;
  balances: Money[];
}

export interface CreateWallet {
  name: string;
  icon: string;
}

export interface CreateTransfer {
  fromWalletId: number;
  toWalletId: number;
  amountMinor: number;
  currency: Currency;
  note?: string | null;
}

export interface CurrencySummary {
  currency: Currency;
  incomeMinor: number;
  expenseMinor: number;
  balanceMinor: number;
}

export interface MonthlySummary {
  month: string;
  currencies: CurrencySummary[];
}

export interface PersonDto {
  id: number;
  name: string;
  phone?: string | null;
  bakongAccountId?: string | null;
  telegramUserId?: number | null;
  telegramUsername?: string | null;
}

export interface SubscriptionDto {
  name: string;
  amountMinor: number;
  currency: Currency;
  categoryId?: number | null;
  lastPaidAt: string;
  timesSeen: number;
}

export interface AgingDto {
  currentMinor: number;
  days1to30Minor: number;
  days31to60Minor: number;
  days61to90Minor: number;
  days90PlusMinor: number;
}

export interface CurrencyReportDto {
  currency: Currency;
  cashMinor: number;
  receivableMinor: number;
  payableMinor: number;
  netWorthMinor: number;
  receivableAging: AgingDto;
  payableAging: AgingDto;
  monthIncomeMinor: number;
  monthExpenseMinor: number;
  monthNetMinor: number;
  collectedMinor: number;
  overdueReceivableMinor: number;
}

export interface FinancialReportDto {
  currencies: CurrencyReportDto[];
  generatedAt: string;
}

export interface DebtDto {
  id: number;
  personId: number;
  personName: string;
  direction: DebtDirection;
  principal: Money;
  paid: Money;
  remaining: Money;
  dueDate?: string | null;
  status: DebtStatus;
  note?: string | null;
  createdAt: string;
  lastRemindedAt?: string | null;
  debtorLinked?: boolean;
  risk: RiskLevel;
  trustScore: number;
  penaltyRate: number;
  isInstallment: boolean;
  personPhone?: string | null;
  personTelegramUsername?: string | null;
}

export interface DebtDashboardDto {
  totalPeopleOweMe: Money;
  totalIOweOthers: Money;
  collectedThisMonth: Money;
  outstandingBalance: Money;
  overdueDebts: Money;
  totalIncomeFromDebtCollection: Money;
  totalExpenseFromDebtRepayment: Money;
}

export interface ReminderResult {
  channel: 'DebtorTelegram' | 'OwnerShare' | 'Skipped';
  message: string;
  shareUrl?: string | null;
  khqrPngBase64?: string | null;
  lastRemindedAt?: string | null;
}

export interface DebtPaymentDto {
  id: number;
  amount: Money;
  khqrMd5?: string | null;
  paidAt: string;
  note?: string | null;
  receiptImage?: string | null;
  verificationStatus: PaymentVerificationStatus;
}

export interface DebtDetail {
  debt: DebtDto;
  payments: DebtPaymentDto[];
}

export interface KhqrResult {
  invoiceId: number;
  qrString: string;
  md5: string;
  pngBase64: string;
  amount: Money;
  personName: string;
  expiresAt: string;
}

export interface NotificationDto {
  id: number;
  title: string;
  message: string;
  actionUrl?: string | null;
  isRead: boolean;
  createdAt: string;
}

export interface GoalDto {
  id: number;
  title: string;
  targetAmountMinor: number;
  currentAmountMinor: number;
  currency: Currency;
  createdAt: string;
  targetDate?: string | null;
}

export interface CreateGoalDto {
  title: string;
  targetAmountMinor: number;
  currency: Currency;
  targetDate?: string | null;
}

export interface UpdateGoalDto {
  title: string;
  targetAmountMinor: number;
  currentAmountMinor: number;
  targetDate?: string | null;
}

export interface TontineMemberDto {
  id: number;
  name: string;
  payoutOrder: number;
  hasReceivedPayout: boolean;
}

export interface TontineDto {
  id: number;
  name: string;
  contribution: Money;
  potPerRound: Money;
  intervalDays: number;
  startDate: string;
  currentRound: number;
  memberCount: number;
  isComplete: boolean;
  nextRecipient?: string | null;
  nextDueDate?: string | null;
  members: TontineMemberDto[];
}

export interface CreateTontine {
  name: string;
  contributionMinor: number;
  currency: Currency;
  intervalDays: number;
  startDate: string;
  memberNames: string[];
}
