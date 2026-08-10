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
  roastMode: boolean;
  xp: number;
  level: number;
  /** User-configured USD→KHR exchange rate (1 USD = N KHR). */
  usdToKhrRate: number;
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
  latitude?: number | null;
  longitude?: number | null;
  placeName?: string | null;
  /** True for debt-financing transfers (hand-over/repayment): real cash moves, but NOT income/expense. */
  isTransfer?: boolean;
  /** Explains special ledger rows that are not operating income/expense. */
  sourceKind?: 'OpeningBalance' | 'ProtectedTransfer' | null;
  /** Server-authoritative permissions; absent on older API versions. */
  canEdit?: boolean;
  canDelete?: boolean;
}

export interface CreateTransaction {
  type: TxType;
  amountMinor: number;
  currency: string;
  categoryId?: number | null;
  note?: string | null;
  occurredAt?: string | null;
  rateSnapshot?: number | null;
  walletId?: number | null;
  latitude?: number | null;
  longitude?: number | null;
  placeName?: string | null;
}

export interface ReceiptItem {
  name: string;
  priceMinor: number;
}

/** A saved product: photo + fixed price + category — teach once, log with one tap or a photo. */
export interface ProductDto {
  id: number;
  name: string;
  priceMinor: number;
  currency: string;
  categoryId?: number | null;
  categoryNameKh?: string | null;
  hasImage: boolean;
  createdAt: string;
  /** How many photos this product has (0–3). */
  imageCount: number;
}

export interface SaveProduct {
  name: string;
  priceMinor: number;
  currency: Currency;
  categoryId: number | null;
  /** Legacy single image — raw base64; null on update keeps existing. */
  base64Image: string | null;
  /** Full desired photo set (up to 3 raw base64). Replaces all product images. */
  base64Images?: string[];
}

export interface ReceiptParsedResult {
  merchantName: string;
  totalAmountMinor: number;
  currency: string;
  items: ReceiptItem[];
  /** Category the AI picked from the user's own list, when confident. */
  suggestedCategory?: string | null;
  suggestedCategoryId?: number | null;
}

export interface WalletDto {
  id: number;
  name: string;
  icon: string;
  balances: Money[];
  isShared?: boolean;
}

export interface WalletOverviewDto {
  wallets: WalletDto[];
  /** Real cash total; matches the cash figure on the home screen. */
  cashBalances: Money[];
  /** Cash movements that have not been linked to a wallet. */
  unassignedBalances: Money[];
}

export type WalletActivityKind = 'Deposit' | 'Withdrawal' | 'TransferIn' | 'TransferOut';

export interface WalletActivityDto {
  key: string;
  kind: WalletActivityKind;
  amount: Money;
  categoryNameKh?: string | null;
  note?: string | null;
  occurredAt: string;
}

export interface CreateWallet {
  name: string;
  icon: string;
  openingBalanceMinor?: number;
  currency?: Currency;
}

export interface UpdateWallet {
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

export interface CategorySpending {
  name: string;
  amountMinor: number;
}

export interface TodaySummary {
  totalSpentMinor: number;
  currency: Currency;
  transactionCount: number;
  topCategories: CategorySpending[];
  usdToKhrRate: number;
  currencies: TodayCurrencySummary[];
}

export interface TodayCurrencySummary {
  currency: Currency;
  totalSpentMinor: number;
  topCategories: CategorySpending[];
}

/** One-tap quick-log button ("កាហ្វេ · 4,000៛"). */
export interface Preset {
  label: string;
  amountMinor: number;
  currency: Currency;
}

/** Daily-use settings. dailyLimitMinor is in KHR riel. */
export interface UserPreference {
  presets: Preset[];
  dailyLimitMinor: number | null;
  digestHour: number;
  enableDailyDigest: boolean;
}

export interface UpdateUserPreference {
  presets?: Preset[];
  dailyLimitMinor?: number | null;
  digestHour?: number;
  enableDailyDigest?: boolean;
  clearDailyLimit?: boolean;
}

export interface AgingDto {
  currentMinor: number;
  days1to30Minor: number;
  days31to60Minor: number;
  days61to90Minor: number;
  days90PlusMinor: number;
}

export interface CategoryBudgetDto {
  category: string;
  spentMinor: number;
  budgetMinor: number;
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
  accruedPenaltyMinor: number;
  monthByCategory: CategoryBudgetDto[];
}

export interface FinancialReportDto {
  currencies: CurrencyReportDto[];
  generatedAt: string;
  combinedNetWorthKhrMinor: number;
  usdToKhrRate: number;
}

export interface TrendPointDto {
  /** "yyyy-MM" */
  month: string;
  incomeMinor: number;
  expenseMinor: number;
}

export interface CurrencyTrendDto {
  currency: Currency;
  months: TrendPointDto[];
}

export interface TrendsDto {
  currencies: CurrencyTrendDto[];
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

// ---- Social gifts (គ្រឿងជំនួន) ----
export type GiftDirection = 'Given' | 'Received';
export type SocialEventType =
  | 'Wedding' | 'Funeral' | 'Housewarming' | 'Birthday' | 'Monk' | 'NewYear' | 'PchumBen' | 'Other';

export interface GiftDto {
  id: number;
  personId: number;
  personName: string;
  direction: GiftDirection;
  amount: Money;
  eventType: SocialEventType;
  eventName?: string | null;
  date: string;
  note?: string | null;
  createdAt: string;
}

export interface CreateGiftDto {
  direction: GiftDirection;
  amountMinor: number;
  currency: Currency;
  eventType: SocialEventType;
  personId?: number | null;
  personName?: string | null;
  eventName?: string | null;
  date?: string | null;
  note?: string | null;
}

export interface GiftReciprocityDto {
  personId: number;
  personName: string;
  currency: Currency;
  givenMinor: number;
  receivedMinor: number;
  netMinor: number;
  lastGiftDate?: string | null;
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

export interface AssetEntryDto {
  name: string;
  type: string;
  amount: Money;
}

export interface LiabilityEntryDto {
  name: string;
  type: string;
  amount: Money;
}

export interface BalanceSheetDto {
  totalAssets: Money;
  totalLiabilities: Money;
  netWorth: Money;
  assets: AssetEntryDto[];
  liabilities: LiabilityEntryDto[];
}

export interface PlCategoryDto {
  categoryId: number;
  categoryNameKh: string;
  categoryNameEn: string;
  icon: string;
  totalAmount: Money;
}

export interface ProfitAndLossDto {
  periodStart: string;
  periodEnd: string;
  totalIncome: Money;
  totalExpense: Money;
  netIncome: Money;
  incomeByCategory: PlCategoryDto[];
  expensesByCategory: PlCategoryDto[];
}

export interface RecurringBillDto {
  name: string;
  amountMinor: number;
  currency: Currency;
  categoryId?: number | null;
  daysSinceLastPaid: number;
  estimatedMonthlyCostMinor: number;
}

export interface CashFlowProjectionDto {
  totalBalanceKhr: number;
  totalUpcomingBillsKhr: number;
  safeToSpendKhr: number;
  usdToKhrRate: number;
  upcomingBills: RecurringBillDto[];
}
