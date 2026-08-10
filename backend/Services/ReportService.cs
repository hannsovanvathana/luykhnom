using LuyKnhom.Api.Data;
using LuyKnhom.Api.Dtos;
using LuyKnhom.Api.Entities;
using Microsoft.EntityFrameworkCore;

namespace LuyKnhom.Api.Services;

public class ReportService : IReportService
{
    private readonly AppDbContext _db;

    public ReportService(AppDbContext db)
    {
        _db = db;
    }

    public async Task<BalanceSheetDto> GetBalanceSheetAsync(long userId, string currency)
    {
        var normCurrency = CurrencyRules.Normalize(currency);

        // 1. Cash (Assets) — the running cash balance = all income minus all expense for this
        // currency, INCLUDING financing transfers (debt hand-overs/repayments move real cash)
        // and INCLUDING transactions not assigned to any wallet. (The old version only counted
        // wallet-tagged rows and silently dropped everything else, so most users' cash — and
        // every debt cash-flow — was missing from net worth.)
        var txs = await _db.Transactions
            .Where(t => t.UserId == userId && t.Currency == normCurrency)
            .ToListAsync();

        var walletBalances = txs.GroupBy(t => t.WalletId)
            .Select(g => new
            {
                WalletId = g.Key,
                Balance = g.Sum(t => t.Type == TransactionType.Income
                    ? t.AmountMinor
                    : -t.AmountMinor)
            }).ToList();

        var wallets = await _db.Wallets.Where(w => w.UserId == userId).ToListAsync();
        var walletIds = wallets.Select(w => w.Id).ToList();
        var transferIn = await _db.Transfers
            .Where(t => walletIds.Contains(t.ToWalletId) && t.Currency == normCurrency)
            .GroupBy(t => t.ToWalletId)
            .Select(g => new { WalletId = g.Key, Amount = g.Sum(t => t.AmountMinor) })
            .ToDictionaryAsync(x => x.WalletId, x => x.Amount);
        var transferOut = await _db.Transfers
            .Where(t => walletIds.Contains(t.FromWalletId) && t.Currency == normCurrency)
            .GroupBy(t => t.FromWalletId)
            .Select(g => new { WalletId = g.Key, Amount = g.Sum(t => t.AmountMinor) })
            .ToDictionaryAsync(x => x.WalletId, x => x.Amount);
        var assetEntries = new List<AssetEntryDto>();
        long totalWalletAssets = 0;

        foreach (var w in wallets)
        {
            var bal = (walletBalances.FirstOrDefault(b => b.WalletId == w.Id)?.Balance ?? 0)
                + transferIn.GetValueOrDefault(w.Id)
                - transferOut.GetValueOrDefault(w.Id);
            if (bal != 0)
                assetEntries.Add(new AssetEntryDto(w.Name, "Wallet", new Money(bal, normCurrency)));
            totalWalletAssets += bal;
        }

        // Cash not assigned to any wallet (most quick-adds + debt transfers). Must be counted
        // or net worth is understated.
        var unassignedCash = walletBalances.FirstOrDefault(b => b.WalletId == null)?.Balance ?? 0;
        if (unassignedCash != 0)
            assetEntries.Add(new AssetEntryDto("សាច់ប្រាក់ (មិនមានកាបូប)", "Cash", new Money(unassignedCash, normCurrency)));
        totalWalletAssets += unassignedCash;

        // 2. Debts (Receivables = Assets, Payables = Liabilities)
        var debts = await _db.Debts
            .Include(d => d.Person)
            .Include(d => d.Payments)
            .Where(d => d.UserId == userId && d.Currency == normCurrency && d.Status != DebtStatus.Cancelled)
            .ToListAsync();

        long totalReceivables = 0;
        long totalPayables = 0;
        var liabilityEntries = new List<LiabilityEntryDto>();

        foreach (var d in debts)
        {
            long paid = d.Payments.Where(p => p.VerificationStatus == PaymentVerificationStatus.Approved).Sum(p => (long?)p.AmountMinor) ?? 0;
            long remaining = Math.Max(0, d.PrincipalMinor - paid);
            if (remaining == 0) continue;

            if (d.Direction == DebtDirection.Receivable)
            {
                assetEntries.Add(new AssetEntryDto($"Receivable: {d.Person.Name}", "ReceivableDebt", new Money(remaining, normCurrency)));
                totalReceivables += remaining;
            }
            else
            {
                liabilityEntries.Add(new LiabilityEntryDto($"Payable: {d.Person.Name}", "PayableDebt", new Money(remaining, normCurrency)));
                totalPayables += remaining;
            }
        }

        long totalAssets = totalWalletAssets + totalReceivables;
        long netWorth = MoneyMath.NetWorth(totalWalletAssets, totalReceivables, totalPayables);

        return new BalanceSheetDto(
            new Money(totalAssets, normCurrency),
            new Money(totalPayables, normCurrency),
            new Money(netWorth, normCurrency),
            assetEntries,
            liabilityEntries
        );
    }

    public async Task<ProfitAndLossDto> GetProfitAndLossAsync(long userId, string currency, DateTime start, DateTime end)
    {
        var normCurrency = CurrencyRules.Normalize(currency);

        // P&L = operating income/expense only. Exclude financing transfers (debt principal
        // hand-overs and repayments) — lending isn't an expense, collecting isn't income.
        var txs = await _db.Transactions
            .Include(t => t.Category)
            .Where(t => t.UserId == userId && t.Currency == normCurrency && t.OccurredAt >= start && t.OccurredAt <= end && !t.IsTransfer)
            .ToListAsync();

        var incomes = txs.Where(t => t.Type == TransactionType.Income).ToList();
        var expenses = txs.Where(t => t.Type == TransactionType.Expense).ToList();

        long totalIncome = incomes.Sum(t => t.AmountMinor);
        long totalExpense = expenses.Sum(t => t.AmountMinor);
        long netIncome = totalIncome - totalExpense;

        var incomeByCat = incomes
            .Where(t => t.Category != null)
            .GroupBy(t => t.Category!.Id)
            .Select(g => new PlCategoryDto(
                g.Key,
                g.First().Category!.NameKh,
                g.First().Category!.NameEn,
                g.First().Category!.Icon ?? "category",
                new Money(g.Sum(t => t.AmountMinor), normCurrency)
            )).OrderByDescending(c => c.TotalAmount.AmountMinor).ToList();

        var expenseByCat = expenses
            .Where(t => t.Category != null)
            .GroupBy(t => t.Category!.Id)
            .Select(g => new PlCategoryDto(
                g.Key,
                g.First().Category!.NameKh,
                g.First().Category!.NameEn,
                g.First().Category!.Icon ?? "category",
                new Money(g.Sum(t => t.AmountMinor), normCurrency)
            )).OrderByDescending(c => c.TotalAmount.AmountMinor).ToList();

        return new ProfitAndLossDto(
            start, end,
            new Money(totalIncome, normCurrency),
            new Money(totalExpense, normCurrency),
            new Money(netIncome, normCurrency),
            incomeByCat,
            expenseByCat
        );
    }

    public async Task<TodaySummaryDto> GetTodaySummaryAsync(long userId)
    {
        var (today, tomorrow) = FinanceCalendar.DayRangeUtc(DateTime.UtcNow);

        var expenses = await _db.Transactions
            .Include(t => t.Category)
            .Where(t => t.UserId == userId && t.Type == TransactionType.Expense && !t.IsTransfer
                && t.OccurredAt >= today && t.OccurredAt < tomorrow)
            .ToListAsync();

        // Keep the primary response separated per currency. The legacy converted KHR total
        // remains for older clients and now includes the exact rate used in the response.
        var user = await _db.Users.FindAsync(userId);
        var rate = MoneyMath.NormalizeUsdToKhrRate(user?.UsdToKhrRate);
        long ToKhr(long minor, string currency) => MoneyMath.ConvertToKhr(minor, currency, rate);

        var total = expenses.Sum(t => ToKhr(t.AmountMinor, t.Currency));
        var count = expenses.Count;

        var topCategories = expenses
            .Where(t => t.CategoryId != null && t.Category != null)
            .GroupBy(t => t.Category!.NameKh)
            .Select(g => new CategorySpendingDto(g.Key, g.Sum(x => ToKhr(x.AmountMinor, x.Currency))))
            .OrderByDescending(x => x.AmountMinor)
            .Take(3)
            .ToList();

        var currencies = expenses
            .GroupBy(t => t.Currency)
            .OrderBy(g => g.Key)
            .Select(g => new TodayCurrencySummaryDto(
                g.Key,
                g.Sum(t => t.AmountMinor),
                g.Where(t => t.Category != null)
                    .GroupBy(t => t.Category!.NameKh)
                    .Select(c => new CategorySpendingDto(c.Key, c.Sum(t => t.AmountMinor)))
                    .OrderByDescending(c => c.AmountMinor)
                    .Take(3)
                    .ToList()))
            .ToList();

        return new TodaySummaryDto(total, "KHR", count, topCategories, rate, currencies);
    }
}
