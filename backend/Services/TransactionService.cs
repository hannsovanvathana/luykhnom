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
    Task<IReadOnlyList<TransactionDto>> ListAsync(long userId, string month);
    Task<MonthlySummaryDto> SummaryAsync(long userId, string month);
    Task<bool> DeleteAsync(long userId, long id);
}

public class TransactionService : ITransactionService
{
    private readonly AppDbContext _db;
    private readonly INotificationService _notify;
    private readonly ITelegramSender _sender;
    private readonly ILogger<TransactionService> _log;

    public TransactionService(
        AppDbContext db, INotificationService notify, ITelegramSender sender, ILogger<TransactionService> log)
    {
        _db = db;
        _notify = notify;
        _sender = sender;
        _log = log;
    }

    public async Task<TransactionDto> CreateAsync(long userId, CreateTransactionDto dto)
    {
        var currency = CurrencyRules.Normalize(dto.Currency);
        if (!CurrencyRules.IsSupported(currency))
            throw new ArgumentException($"Unsupported currency '{dto.Currency}'");
        if (dto.AmountMinor <= 0)
            throw new ArgumentException("AmountMinor must be positive");

        // Validate category ownership (system default = null UserId, or owned by user).
        if (dto.CategoryId is { } catId)
        {
            var owns = await _db.Categories.AnyAsync(c =>
                c.Id == catId && (c.UserId == null || c.UserId == userId));
            if (!owns) throw new ArgumentException("Invalid category");
        }

        await ValidateWalletAsync(userId, dto.WalletId);

        // RateSnapshot: 1 for the base currency, otherwise the provided rate.
        var rate = currency == CurrencyRules.Base
            ? 1m
            : dto.RateSnapshot ?? 0m;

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
            OccurredAt = dto.OccurredAt ?? DateTime.UtcNow,
            CreatedAt = DateTime.UtcNow
        };
        _db.Transactions.Add(entity);
        await _db.SaveChangesAsync();

        await CheckBudgetAlertAsync(userId, entity);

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

            var targetMonth = DateTime.Parse($"{tx.OccurredAt:yyyy-MM}-01").ToUniversalTime().Date;
            var nextMonth = targetMonth.AddMonths(1);

            var budget = await _db.Budgets
                .Include(b => b.Category)
                .FirstOrDefaultAsync(b => b.UserId == userId && b.CategoryId == catId
                    && b.Month == targetMonth && b.Currency == tx.Currency);
            if (budget is null || budget.AmountMinor <= 0) return;

            var spentAfter = await _db.Transactions
                .Where(t => t.UserId == userId && t.CategoryId == catId && t.Type == TransactionType.Expense
                    && t.Currency == tx.Currency && t.OccurredAt >= targetMonth && t.OccurredAt < nextMonth)
                .SumAsync(t => (long?)t.AmountMinor) ?? 0;
            var spentBefore = spentAfter - tx.AmountMinor;

            // Only the transaction that crosses the line triggers the alert.
            if (!(spentBefore < budget.AmountMinor && spentAfter >= budget.AmountMinor)) return;

            var catName = budget.Category?.NameKh ?? "ប្រភេទនេះ";
            var over = spentAfter - budget.AmountMinor;
            var msg = $"ប្រភេទ «{catName}» ហួសថវិកាខែនេះហើយ! ថវិកា {FormatMinor(budget.AmountMinor, tx.Currency)} · "
                    + $"ចាយ {FormatMinor(spentAfter, tx.Currency)} (លើស {FormatMinor(over, tx.Currency)})";

            await _notify.CreateAsync(userId, "⚠️ ហួសថវិកា", msg, "/budgets");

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

        var currency = CurrencyRules.Normalize(dto.Currency);
        if (!CurrencyRules.IsSupported(currency))
            throw new ArgumentException($"Unsupported currency '{dto.Currency}'");
        if (dto.AmountMinor <= 0)
            throw new ArgumentException("AmountMinor must be positive");

        if (dto.CategoryId is { } catId)
        {
            var owns = await _db.Categories.AnyAsync(c =>
                c.Id == catId && (c.UserId == null || c.UserId == userId));
            if (!owns) throw new ArgumentException("Invalid category");
        }

        await ValidateWalletAsync(userId, dto.WalletId);

        entity.Type = dto.Type;
        entity.AmountMinor = dto.AmountMinor;
        entity.Currency = currency;
        entity.RateSnapshot = currency == CurrencyRules.Base ? 1m : dto.RateSnapshot ?? entity.RateSnapshot;
        entity.CategoryId = dto.CategoryId;
        entity.WalletId = dto.WalletId;
        entity.Note = dto.Note;
        if (dto.OccurredAt is { } occurred) entity.OccurredAt = occurred;
        await _db.SaveChangesAsync();

        return await ToDtoAsync(entity.Id, userId);
    }

    public async Task<IReadOnlyList<TransactionDto>> ListAsync(long userId, string month)
    {
        var (start, end) = MonthRange(month);
        return await _db.Transactions
            .Where(t => t.UserId == userId && t.OccurredAt >= start && t.OccurredAt < end)
            .OrderByDescending(t => t.OccurredAt).ThenByDescending(t => t.Id)
            .Select(t => new TransactionDto(
                t.Id, t.Type, new Money(t.AmountMinor, t.Currency), t.RateSnapshot,
                t.CategoryId, t.Category!.NameKh, t.Category!.NameEn, t.Category!.Icon,
                t.Note, t.OccurredAt, t.CreatedAt, t.WalletId))
            .ToListAsync();
    }

    public async Task<MonthlySummaryDto> SummaryAsync(long userId, string month)
    {
        var (start, end) = MonthRange(month);
        var rows = await _db.Transactions
            .Where(t => t.UserId == userId && t.OccurredAt >= start && t.OccurredAt < end)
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
        var entity = await _db.Transactions.FirstOrDefaultAsync(t => t.Id == id && t.UserId == userId);
        if (entity is null) return false;
        _db.Transactions.Remove(entity);
        await _db.SaveChangesAsync();
        return true;
    }

    private async Task<TransactionDto?> ToDtoAsync(long id, long userId) =>
        await _db.Transactions
            .Where(t => t.Id == id && t.UserId == userId)
            .Select(t => new TransactionDto(
                t.Id, t.Type, new Money(t.AmountMinor, t.Currency), t.RateSnapshot,
                t.CategoryId, t.Category!.NameKh, t.Category!.NameEn, t.Category!.Icon,
                t.Note, t.OccurredAt, t.CreatedAt, t.WalletId))
            .FirstOrDefaultAsync();

    /// <summary>Ensures a wallet belongs to the user (when one is specified).</summary>
    private async Task ValidateWalletAsync(long userId, long? walletId)
    {
        if (walletId is { } id)
        {
            var owns = await _db.Wallets.AnyAsync(w => w.Id == id && w.UserId == userId);
            if (!owns) throw new ArgumentException("Invalid wallet");
        }
    }

    /// <summary>Parse "YYYY-MM" to a UTC [start, end) range. Defaults to current month.</summary>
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
            var now = DateTime.UtcNow;
            year = now.Year; m = now.Month;
        }
        var start = new DateTime(year, m, 1, 0, 0, 0, DateTimeKind.Utc);
        return (start, start.AddMonths(1));
    }
}
