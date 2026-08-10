using System.Globalization;
using LuyKnhom.Api.Data;
using LuyKnhom.Api.Dtos;
using LuyKnhom.Api.Entities;
using LuyKnhom.Api.Services.Bot;
using Microsoft.EntityFrameworkCore;

namespace LuyKnhom.Api.Services;

public interface ITransactionService
{
    Task<TransactionDto> CreateAsync(long userId, CreateTransactionDto dto);
    Task<TransactionDto?> GetAsync(long userId, long id);
    Task<TransactionDto?> UpdateAsync(long userId, long id, UpdateTransactionDto dto);
    Task<IReadOnlyList<TransactionDto>> ListAsync(long userId, string month, string? query = null);
    Task<IReadOnlyList<TransactionDto>> GetLocationsAsync(long userId, int months);
    Task<MonthlySummaryDto> SummaryAsync(long userId, string month);
    Task<CashFlowProjectionDto> GetCashFlowProjectionAsync(long userId);
    Task<bool> DeleteAsync(long userId, long id);
    Task<string> GetUserHabitsContextAsync(long userId);
    Task<string> GetCoachContextAsync(long userId);
}

public class TransactionService : ITransactionService
{
    private readonly AppDbContext _db;
    private readonly INotificationService _notify;
    private readonly ITelegramSender _sender;
    private readonly IWalletService _walletService;
    private readonly ICategoryMemoryService _categoryMemory;
    private readonly ILogger<TransactionService> _log;

    public TransactionService(
        AppDbContext db, INotificationService notify, ITelegramSender sender, IWalletService walletService,
        ICategoryMemoryService categoryMemory, ILogger<TransactionService> log)
    {
        _db = db;
        _notify = notify;
        _sender = sender;
        _walletService = walletService;
        _categoryMemory = categoryMemory;
        _log = log;
    }

    public async Task<TransactionDto> CreateAsync(long userId, CreateTransactionDto dto)
    {
        var currency = CurrencyRules.Normalize(dto.Currency);
        if (!CurrencyRules.IsSupported(currency))
            throw new ArgumentException($"Unsupported currency '{dto.Currency}'");
        if (dto.AmountMinor <= 0)
            throw new ArgumentException("AmountMinor must be positive");
        ValidateText(dto.Note, dto.PlaceName);

        // Validate category ownership (system default = null UserId, or owned by user).
        if (dto.CategoryId is { } catId)
        {
            var owns = await _db.Categories.AnyAsync(c =>
                c.Id == catId && (c.UserId == null || c.UserId == userId));
            if (!owns) throw new ArgumentException("Invalid category");
        }

        await ValidateWalletAsync(userId, dto.WalletId);

        // Never persist a zero/negative USD snapshot. A missing client value uses the
        // user's configured rate so bot, Mini App, and API-created rows stay consistent.
        var rate = await ResolveRateSnapshotAsync(userId, currency, dto.RateSnapshot);

        var entity = new Transaction
        {
            UserId = userId,
            CategoryId = dto.CategoryId,
            WalletId = dto.WalletId,
            Type = dto.Type,
            AmountMinor = dto.AmountMinor,
            Currency = currency,
            RateSnapshot = rate,
            Note = dto.Note,
            Latitude = dto.Latitude,
            Longitude = dto.Longitude,
            PlaceName = dto.PlaceName,
            OccurredAt = dto.OccurredAt ?? DateTime.UtcNow,
            CreatedAt = DateTime.UtcNow
        };
        _db.Transactions.Add(entity);
        // XP Gamification
        var user = await _db.Users.FindAsync(userId);
        if (user != null)
        {
            user.XP += entity.Type == TransactionType.Expense ? 10 : 20;
            user.Level = (user.XP / 100) + 1;
        }

        await _db.SaveChangesAsync();

        if (entity.Type == TransactionType.Expense && user != null)
        {
            await CheckBudgetAlertAsync(userId, entity);
        }

        // Learn keyword→category so future quick-adds auto-categorize (best-effort).
        if (entity.CategoryId is { } learnedCat)
            await _categoryMemory.RecordAsync(userId, entity.Note, learnedCat);

        return await ToDtoAsync(entity.Id, userId)
               ?? throw new InvalidOperationException("Created transaction not found");
    }

    /// <summary>
    /// Alert (in-app + Telegram) the first time an expense pushes a category over its
    /// monthly budget. Only fires on the crossing transaction to avoid spam. Month math
    /// mirrors BudgetsController so the numbers match what the budgets screen shows.
    /// </summary>
    private async Task CheckBudgetAlertAsync(long userId, Transaction tx)
    {
        try
        {
            if (tx.Type != TransactionType.Expense || tx.CategoryId is not { } catId) return;

            var localOccurred = FinanceCalendar.ToLocal(tx.OccurredAt);
            var targetMonth = FinanceCalendar.BudgetMonth(localOccurred.Year, localOccurred.Month);
            var (monthStart, nextMonth) = FinanceCalendar.MonthRangeUtc(localOccurred.Year, localOccurred.Month);

            var budget = await _db.Budgets
                .Include(b => b.Category)
                .FirstOrDefaultAsync(b => b.UserId == userId && b.CategoryId == catId
                    && b.Month == targetMonth && b.Currency == tx.Currency);
            if (budget is null || budget.AmountMinor <= 0) return;

            var spentAfter = await _db.Transactions
                .Where(t => t.UserId == userId && t.CategoryId == catId && t.Type == TransactionType.Expense
                    && t.Currency == tx.Currency && !t.IsTransfer
                    && t.OccurredAt >= monthStart && t.OccurredAt < nextMonth)
                .SumAsync(t => (long?)t.AmountMinor) ?? 0;
            var spentBefore = spentAfter - tx.AmountMinor;

            // Only the transaction that crosses the line triggers the alert.
            if (!(spentBefore < budget.AmountMinor && spentAfter >= budget.AmountMinor)) return;

            var catName = budget.Category?.NameKh ?? "ប្រភេទនេះ";
            var over = spentAfter - budget.AmountMinor;
            var msg = $"ប្រភេទ «{catName}» ហួសថវិកាខែនេះហើយ! ថវិកា {FormatMinor(budget.AmountMinor, tx.Currency)} · "
                    + $"ចាយ {FormatMinor(spentAfter, tx.Currency)} (លើស {FormatMinor(over, tx.Currency)})";

            // In-app notification title stays emoji-free (Mini App = clean icons only).
            await _notify.CreateAsync(userId, "ហួសថវិកា", msg, "/budgets");

            var ownerTg = await _db.Users.Where(u => u.Id == userId)
                .Select(u => u.TelegramUserId).FirstOrDefaultAsync();
            if (ownerTg is { } chatId) await _sender.SendTextAsync(chatId, $"⚠️ {msg}");
        }
        catch (Exception ex)
        {
            _log.LogWarning(ex, "Budget alert check failed for user {UserId}", userId);
        }
    }

    private static string FormatMinor(long minor, string currency) =>
        string.Equals(currency, "USD", StringComparison.OrdinalIgnoreCase)
            ? "$" + (minor / 100m).ToString("N2", CultureInfo.InvariantCulture)
            : minor.ToString("N0", CultureInfo.InvariantCulture) + "៛";

    public async Task<TransactionDto?> GetAsync(long userId, long id)
        => await ToDtoAsync(id, userId);

    public async Task<TransactionDto?> UpdateAsync(long userId, long id, UpdateTransactionDto dto)
    {
        var entity = await _db.Transactions.FirstOrDefaultAsync(t => t.Id == id && t.UserId == userId);
        if (entity is null) return null;
        var isOpeningBalance = IsOpeningBalance(entity);
        if (entity.IsTransfer && !isOpeningBalance)
            throw new ArgumentException("This transfer is managed by its source record and cannot be edited here");

        var currency = CurrencyRules.Normalize(dto.Currency);
        if (!CurrencyRules.IsSupported(currency))
            throw new ArgumentException($"Unsupported currency '{dto.Currency}'");
        if (dto.AmountMinor <= 0)
            throw new ArgumentException("AmountMinor must be positive");
        ValidateText(dto.Note, dto.PlaceName);

        if (!isOpeningBalance && dto.CategoryId is { } catId)
        {
            var owns = await _db.Categories.AnyAsync(c =>
                c.Id == catId && (c.UserId == null || c.UserId == userId));
            if (!owns) throw new ArgumentException("Invalid category");
        }

        if (isOpeningBalance && dto.WalletId != entity.WalletId)
            throw new ArgumentException("An opening balance must stay in its original wallet");
        await ValidateWalletAsync(userId, isOpeningBalance ? entity.WalletId : dto.WalletId);

        entity.Type = isOpeningBalance ? TransactionType.Income : dto.Type;
        entity.AmountMinor = dto.AmountMinor;
        entity.Currency = currency;
        entity.RateSnapshot = await ResolveRateSnapshotAsync(userId, currency, dto.RateSnapshot);
        entity.CategoryId = isOpeningBalance ? null : dto.CategoryId;
        entity.WalletId = isOpeningBalance ? entity.WalletId : dto.WalletId;
        entity.Note = isOpeningBalance ? WalletService.OpeningBalanceNote : dto.Note;
        if (!isOpeningBalance)
        {
            entity.Latitude = dto.Latitude ?? entity.Latitude;
            entity.Longitude = dto.Longitude ?? entity.Longitude;
            entity.PlaceName = dto.PlaceName ?? entity.PlaceName;
        }
        if (dto.OccurredAt is { } occurred) entity.OccurredAt = occurred;

        // Gifts post a normal income/expense transaction. When that transaction is
        // edited from History, keep the gift ledger in sync so its amount and the
        // dashboard totals cannot disagree.
        var linkedGift = await _db.Gifts.FirstOrDefaultAsync(g =>
            g.UserId == userId && g.TransactionId == entity.Id);
        if (linkedGift is not null)
        {
            linkedGift.Direction = entity.Type == TransactionType.Income
                ? GiftDirection.Received
                : GiftDirection.Given;
            linkedGift.AmountMinor = entity.AmountMinor;
            linkedGift.Currency = entity.Currency;
            linkedGift.RateSnapshot = entity.RateSnapshot;
            linkedGift.Date = entity.OccurredAt;
            linkedGift.Note = entity.Note;
        }

        await _db.SaveChangesAsync();

        if (entity.CategoryId is { } learnedCat)
            await _categoryMemory.RecordAsync(userId, entity.Note, learnedCat);

        return await ToDtoAsync(entity.Id, userId);
    }

    public async Task<IReadOnlyList<TransactionDto>> ListAsync(long userId, string month, string? query = null)
    {
        var (start, end) = MonthRange(month);

        var sharedWalletIds = await _db.WalletShares
            .Where(ws => ws.UserId == userId)
            .Select(ws => ws.WalletId)
            .ToListAsync();

        var q = _db.Transactions
            .Where(t => (t.UserId == userId || (t.WalletId != null && sharedWalletIds.Contains(t.WalletId.Value))) 
                     && t.OccurredAt >= start && t.OccurredAt < end);

        if (!string.IsNullOrWhiteSpace(query))
        {
            var lowerQuery = query.ToLower();
            q = q.Where(t => 
                (t.Note != null && t.Note.ToLower().Contains(lowerQuery)) ||
                (t.Category != null && (t.Category.NameKh.ToLower().Contains(lowerQuery) || t.Category.NameEn!.ToLower().Contains(lowerQuery)))
            );
        }

        return await q
            .OrderByDescending(t => t.OccurredAt).ThenByDescending(t => t.Id)
            .Select(t => new TransactionDto(
                t.Id, t.Type, new Money(t.AmountMinor, t.Currency), t.RateSnapshot,
                t.CategoryId, t.Category!.NameKh, t.Category!.NameEn, t.Category!.Icon,
                t.Note, t.OccurredAt, t.CreatedAt, t.WalletId, t.Latitude, t.Longitude, t.IsTransfer, t.PlaceName,
                t.IsTransfer
                    ? (t.Type == TransactionType.Income && t.Note == WalletService.OpeningBalanceNote ? "OpeningBalance" : "ProtectedTransfer")
                    : null,
                t.UserId == userId && (!t.IsTransfer || (t.Type == TransactionType.Income && t.Note == WalletService.OpeningBalanceNote)),
                t.UserId == userId && (!t.IsTransfer || (t.Type == TransactionType.Income && t.Note == WalletService.OpeningBalanceNote))))
            .ToListAsync();
    }

    /// <summary>Geo-tagged transactions over the last <paramref name="months"/> months
    /// (0 or negative = all time), newest first — powers the spending map and "top places".</summary>
    public async Task<IReadOnlyList<TransactionDto>> GetLocationsAsync(long userId, int months)
    {
        var q = _db.Transactions
            .Where(t => t.UserId == userId && t.Latitude != null && t.Longitude != null);

        if (months > 0)
        {
            var cutoff = DateTime.UtcNow.AddMonths(-months);
            q = q.Where(t => t.OccurredAt >= cutoff);
        }

        return await q
            .OrderByDescending(t => t.OccurredAt).ThenByDescending(t => t.Id)
            .Select(t => new TransactionDto(
                t.Id, t.Type, new Money(t.AmountMinor, t.Currency), t.RateSnapshot,
                t.CategoryId, t.Category!.NameKh, t.Category!.NameEn, t.Category!.Icon,
                t.Note, t.OccurredAt, t.CreatedAt, t.WalletId, t.Latitude, t.Longitude, t.IsTransfer, t.PlaceName,
                t.IsTransfer
                    ? (t.Type == TransactionType.Income && t.Note == WalletService.OpeningBalanceNote ? "OpeningBalance" : "ProtectedTransfer")
                    : null,
                !t.IsTransfer || (t.Type == TransactionType.Income && t.Note == WalletService.OpeningBalanceNote),
                !t.IsTransfer || (t.Type == TransactionType.Income && t.Note == WalletService.OpeningBalanceNote)))
            .ToListAsync();
    }

    public async Task<MonthlySummaryDto> SummaryAsync(long userId, string month)
    {
        var (start, end) = MonthRange(month);
        // Exclude financing transfers (debt hand-overs / repayments) — they are cash moves,
        // not income/expense, so they must not appear in the monthly income/expense totals.
        var rows = await _db.Transactions
            .Where(t => t.UserId == userId && t.OccurredAt >= start && t.OccurredAt < end && !t.IsTransfer)
            .GroupBy(t => new { t.Currency, t.Type })
            .Select(g => new { g.Key.Currency, g.Key.Type, Sum = g.Sum(x => x.AmountMinor) })
            .ToListAsync();

        var byCurrency = rows
            .GroupBy(r => r.Currency)
            .Select(g =>
            {
                var income = g.Where(x => x.Type == TransactionType.Income).Sum(x => x.Sum);
                var expense = g.Where(x => x.Type == TransactionType.Expense).Sum(x => x.Sum);
                return new CurrencySummaryDto(g.Key, income, expense, income - expense);
            })
            .OrderBy(c => c.Currency)
            .ToList();

        return new MonthlySummaryDto(month, byCurrency);
    }

    public async Task<bool> DeleteAsync(long userId, long id)
    {
        var t = await _db.Transactions.FirstOrDefaultAsync(x => x.Id == id && x.UserId == userId);
        if (t == null) return false;
        if (t.IsTransfer && !IsOpeningBalance(t))
            throw new ArgumentException("This transfer is managed by its source record and cannot be deleted here");

        // A social gift owns the normal transaction it posted. History is also a
        // supported deletion entry point, so remove the source record here instead
        // of leaving an orphan gift that can reappear in reciprocity reports.
        var linkedGift = await _db.Gifts.FirstOrDefaultAsync(g =>
            g.UserId == userId && g.TransactionId == t.Id);
        if (linkedGift is not null) _db.Gifts.Remove(linkedGift);

        _db.Transactions.Remove(t);
        await _db.SaveChangesAsync();
        return true;
    }

    public async Task<string> GetUserHabitsContextAsync(long userId)
    {
        var cutoff = DateTime.UtcNow.AddDays(-60);
        var recent = await _db.Transactions
            .Where(t => t.UserId == userId && t.CreatedAt >= cutoff && t.Type == TransactionType.Expense)
            .GroupBy(t => new { t.Note, t.Currency })
            .Select(g => new
            {
                Keyword = g.Key.Note,
                g.Key.Currency,
                Count = g.Count(),
                AvgAmount = g.Average(t => t.AmountMinor)
            })
            .OrderByDescending(x => x.Count)
            .Take(10)
            .ToListAsync();

        if (recent.Count == 0) return "";

        var lines = recent.Select(r => $"- {r.Keyword}: usually {r.AvgAmount:N0} {r.Currency}");
        return "User's frequent recent expenses:\n" + string.Join("\n", lines);
    }

    public async Task<string> GetCoachContextAsync(long userId)
    {
        var now = FinanceCalendar.ToLocal(DateTime.UtcNow);
        var monthStr = now.ToString("yyyy-MM");
        
        var summary = await SummaryAsync(userId, monthStr);
        if (summary == null || !summary.Currencies.Any()) return "No data for this month.";

        var lines = new List<string> { $"Month: {monthStr}" };
        foreach(var c in summary.Currencies)
        {
            lines.Add($"Currency: {c.Currency}, Income: {c.IncomeMinor}, Expense: {c.ExpenseMinor}, Balance: {c.BalanceMinor}");
        }

        return string.Join("\n", lines);
    }

    private async Task<TransactionDto?> ToDtoAsync(long id, long userId)
    {
        var sharedWalletIds = await _db.WalletShares
            .Where(ws => ws.UserId == userId)
            .Select(ws => ws.WalletId)
            .ToListAsync();

        return await _db.Transactions
            .Where(t => t.Id == id && (t.UserId == userId || (t.WalletId != null && sharedWalletIds.Contains(t.WalletId.Value))))
            .Select(t => new TransactionDto(
                t.Id, t.Type, new Money(t.AmountMinor, t.Currency), t.RateSnapshot,
                t.CategoryId, t.Category!.NameKh, t.Category!.NameEn, t.Category!.Icon,
                t.Note, t.OccurredAt, t.CreatedAt, t.WalletId, t.Latitude, t.Longitude, t.IsTransfer, t.PlaceName,
                t.IsTransfer
                    ? (t.Type == TransactionType.Income && t.Note == WalletService.OpeningBalanceNote ? "OpeningBalance" : "ProtectedTransfer")
                    : null,
                t.UserId == userId && (!t.IsTransfer || (t.Type == TransactionType.Income && t.Note == WalletService.OpeningBalanceNote)),
                t.UserId == userId && (!t.IsTransfer || (t.Type == TransactionType.Income && t.Note == WalletService.OpeningBalanceNote))))
            .FirstOrDefaultAsync();
    }

    private static bool IsOpeningBalance(Transaction transaction) =>
        transaction.IsTransfer
        && transaction.Type == TransactionType.Income
        && transaction.Note == WalletService.OpeningBalanceNote;

    /// <summary>Ensures a wallet belongs to the user (when one is specified).</summary>
    private async Task ValidateWalletAsync(long userId, long? walletId)
    {
        if (walletId is { } id)
        {
            var owns = await _db.Wallets.AnyAsync(w => w.Id == id && w.UserId == userId);
            var shared = await _db.WalletShares.AnyAsync(ws => ws.WalletId == id && ws.UserId == userId);
            if (!owns && !shared) throw new ArgumentException("Invalid wallet");
        }
    }

    private async Task<decimal> ResolveRateSnapshotAsync(long userId, string currency, decimal? requestedRate)
    {
        if (currency == CurrencyRules.Base) return 1m;
        if (requestedRate is > 0m) return requestedRate.Value;

        var userRate = await _db.Users.Where(u => u.Id == userId)
            .Select(u => (decimal?)u.UsdToKhrRate)
            .FirstOrDefaultAsync();
        return MoneyMath.NormalizeUsdToKhrRate(userRate);
    }

    private static void ValidateText(string? note, string? placeName)
    {
        if (note?.Length > 500) throw new ArgumentException("Note cannot exceed 500 characters");
        if (placeName?.Length > 200) throw new ArgumentException("Place name cannot exceed 200 characters");
    }

    /// <summary>Parse "YYYY-MM" to Cambodia-local calendar boundaries expressed in UTC.</summary>
    private static (DateTime start, DateTime end) MonthRange(string? month)
    {
        int year, m;
        if (!string.IsNullOrWhiteSpace(month) &&
            DateTime.TryParse($"{month}-01", out var parsed))
        {
            year = parsed.Year; m = parsed.Month;
        }
        else
        {
            var now = FinanceCalendar.ToLocal(DateTime.UtcNow);
            year = now.Year; m = now.Month;
        }
        return FinanceCalendar.MonthRangeUtc(year, m);
    }

    public async Task<CashFlowProjectionDto> GetCashFlowProjectionAsync(long userId)
    {
        var now = DateTime.UtcNow;
        var threeMonthsAgo = now.AddMonths(-3);

        // Get past 3 months of expenses
        var transactions = await _db.Transactions
            .Where(t => t.UserId == userId && t.Type == TransactionType.Expense
                && !t.IsTransfer && t.OccurredAt >= threeMonthsAgo)
            .ToListAsync();

        var userRate = await _db.Users.Where(u => u.Id == userId)
            .Select(u => (decimal?)u.UsdToKhrRate)
            .FirstOrDefaultAsync();
        var usdToKhrRate = MoneyMath.NormalizeUsdToKhrRate(userRate);

        var upcomingBills = new List<RecurringBillDto>();
        long upcomingKhr = 0;

        var groups = transactions
            .GroupBy(t => new { t.AmountMinor, t.Currency, t.CategoryId })
            .Where(g => g.Count() >= 2)
            .ToList();

        foreach (var group in groups)
        {
            var lastPayment = group.OrderByDescending(t => t.OccurredAt).First();
            var daysSinceLast = (now - lastPayment.OccurredAt).TotalDays;

            // If it's a recurring bill and likely due within the next 30 days
            if (daysSinceLast >= 15 && daysSinceLast <= 40)
            {
                var name = !string.IsNullOrWhiteSpace(lastPayment.Note) ? lastPayment.Note : "វិក្កយបត្រ (Bill)";
                upcomingBills.Add(new RecurringBillDto(
                    name, group.Key.AmountMinor, group.Key.Currency, group.Key.CategoryId, (int)daysSinceLast, group.Key.AmountMinor));
                
                // Add to total KHR projection
                upcomingKhr = checked(upcomingKhr + MoneyMath.ConvertToKhr(
                    group.Key.AmountMinor, group.Key.Currency, usdToKhrRate));
            }
        }

        // Get total balance from all wallets
        var wallets = await _walletService.ListAsync(userId);
        long totalBalanceKhr = 0;
        foreach (var w in wallets)
        {
            foreach (var b in w.Balances)
            {
                totalBalanceKhr = checked(totalBalanceKhr + MoneyMath.ConvertToKhr(
                    b.AmountMinor, b.Currency, usdToKhrRate));
            }
        }

        return new CashFlowProjectionDto(
            totalBalanceKhr,
            upcomingKhr,
            totalBalanceKhr - upcomingKhr,
            usdToKhrRate,
            upcomingBills.OrderByDescending(b => b.DaysSinceLastPaid).ToList()
        );
    }
}
