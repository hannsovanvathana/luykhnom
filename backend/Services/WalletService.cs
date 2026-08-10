using LuyKnhom.Api.Data;
using LuyKnhom.Api.Dtos;
using LuyKnhom.Api.Entities;
using Microsoft.EntityFrameworkCore;
using System.Data;

namespace LuyKnhom.Api.Services;

public interface IWalletService
{
    Task<WalletDto> CreateAsync(long userId, CreateWalletDto dto);
    Task<IReadOnlyList<WalletDto>> ListAsync(long userId);
    Task<WalletOverviewDto> GetOverviewAsync(long userId);
    Task<WalletDto?> UpdateAsync(long userId, long id, UpdateWalletDto dto);
    Task<bool> DeleteAsync(long userId, long id);
    Task<TransferDto> CreateTransferAsync(long userId, CreateTransferDto dto);
    Task<bool> ShareAsync(long userId, long walletId, string targetUsername);
    Task<IReadOnlyList<WalletActivityDto>?> GetTransactionsAsync(long userId, long walletId);
}

public class WalletService : IWalletService
{
    public const string OpeningBalanceNote = "សមតុល្យដើម";

    private readonly AppDbContext _db;
    public WalletService(AppDbContext db) => _db = db;
    private sealed record WalletBalanceRow(string Currency, bool IsUnassigned, TransactionType Type, long AmountMinor);

    public async Task<WalletDto> CreateAsync(long userId, CreateWalletDto dto)
    {
        if (string.IsNullOrWhiteSpace(dto.Name))
            throw new ArgumentException("Name is required");
        if (dto.Name.Trim().Length > 100)
            throw new ArgumentException("Name cannot exceed 100 characters");
        if (dto.OpeningBalanceMinor < 0)
            throw new ArgumentException("Opening balance cannot be negative");
        var openingCurrency = CurrencyRules.Normalize(dto.Currency);
        if (!CurrencyRules.IsSupported(openingCurrency))
            throw new ArgumentException($"Unsupported currency '{dto.Currency}'");
        var w = new Wallet
        {
            UserId = userId,
            Name = dto.Name.Trim(),
            Icon = string.IsNullOrWhiteSpace(dto.Icon) ? "wallet" : dto.Icon.Trim(),
            CreatedAt = DateTime.UtcNow
        };
        _db.Wallets.Add(w);
        await _db.SaveChangesAsync();

        // Optional opening balance: seed it as an Income row flagged IsTransfer so it counts
        // toward the wallet balance / net worth but is excluded from P&L and income totals
        // (an opening balance isn't earned income). No category needed.
        if (dto.OpeningBalanceMinor > 0)
        {
            var rate = openingCurrency == CurrencyRules.Base
                ? 1m
                : (await _db.Users.Where(u => u.Id == userId).Select(u => u.UsdToKhrRate).FirstOrDefaultAsync() is var r && r > 0 ? r : 4100m);
            _db.Transactions.Add(new Transaction
            {
                UserId = userId,
                WalletId = w.Id,
                Type = TransactionType.Income,
                AmountMinor = dto.OpeningBalanceMinor,
                Currency = openingCurrency,
                RateSnapshot = rate,
                IsTransfer = true,
                Note = OpeningBalanceNote,
                OccurredAt = DateTime.UtcNow,
                CreatedAt = DateTime.UtcNow
            });
            await _db.SaveChangesAsync();
            return new WalletDto(w.Id, w.Name, w.Icon, new List<Money> { new(dto.OpeningBalanceMinor, openingCurrency) });
        }

        return new WalletDto(w.Id, w.Name, w.Icon, new List<Money> { new(0, "KHR") });
    }

    public async Task<IReadOnlyList<WalletDto>> ListAsync(long userId)
    {
        var sharedWalletIds = await _db.WalletShares
            .Where(ws => ws.UserId == userId)
            .Select(ws => ws.WalletId)
            .ToListAsync();

        var wallets = await _db.Wallets
            .Where(w => w.UserId == userId || sharedWalletIds.Contains(w.Id))
            .OrderBy(w => w.CreatedAt)
            .ToListAsync();
        if (wallets.Count == 0) return new List<WalletDto>();

        var walletIds = wallets.Select(w => w.Id).ToList();

        var txnRows = await _db.Transactions
            .Where(t => t.WalletId != null && walletIds.Contains(t.WalletId.Value))
            .GroupBy(t => new { t.WalletId, t.Currency, t.Type })
            .Select(g => new { g.Key.WalletId, g.Key.Currency, g.Key.Type, Sum = g.Sum(x => x.AmountMinor) })
            .ToListAsync();

        var trIn = await _db.Transfers
            .Where(t => walletIds.Contains(t.ToWalletId))
            .GroupBy(t => new { t.ToWalletId, t.Currency })
            .Select(g => new { WalletId = g.Key.ToWalletId, g.Key.Currency, Sum = g.Sum(x => x.AmountMinor) })
            .ToListAsync();

        var trOut = await _db.Transfers
            .Where(t => walletIds.Contains(t.FromWalletId))
            .GroupBy(t => new { t.FromWalletId, t.Currency })
            .Select(g => new { WalletId = g.Key.FromWalletId, g.Key.Currency, Sum = g.Sum(x => x.AmountMinor) })
            .ToListAsync();

        var result = new List<WalletDto>();
        foreach (var w in wallets)
        {
            var bal = new Dictionary<string, long>();
            foreach (var r in txnRows.Where(r => r.WalletId == w.Id))
                bal[r.Currency] = bal.GetValueOrDefault(r.Currency) + (r.Type == TransactionType.Income ? r.Sum : -r.Sum);
            foreach (var r in trIn.Where(r => r.WalletId == w.Id))
                bal[r.Currency] = bal.GetValueOrDefault(r.Currency) + r.Sum;
            foreach (var r in trOut.Where(r => r.WalletId == w.Id))
                bal[r.Currency] = bal.GetValueOrDefault(r.Currency) - r.Sum;

            var balances = bal.OrderBy(kv => kv.Key).Select(kv => new Money(kv.Value, kv.Key)).ToList();
            if (balances.Count == 0) balances.Add(new Money(0, "KHR"));
            result.Add(new WalletDto(w.Id, w.Name, w.Icon, balances, w.UserId != userId));
        }
        return result;
    }

    public async Task<WalletOverviewDto> GetOverviewAsync(long userId)
    {
        var wallets = await ListAsync(userId);

        // These totals intentionally use only the current user's transactions. A shared
        // wallet can contain another person's activity, but that activity must not inflate
        // the signed-in user's home cash balance.
        var rows = await _db.Transactions
            .Where(t => t.UserId == userId)
            .GroupBy(t => new { t.Currency, IsUnassigned = t.WalletId == null, t.Type })
            .Select(g => new WalletBalanceRow(
                g.Key.Currency,
                g.Key.IsUnassigned,
                g.Key.Type,
                g.Sum(t => t.AmountMinor)))
            .ToListAsync();

        static List<Money> SumByCurrency(IEnumerable<WalletBalanceRow> source) => source
            .GroupBy(r => r.Currency, StringComparer.OrdinalIgnoreCase)
            .Select(g => new Money(
                MoneyMath.CashBalance(g.Select(r => (r.Type == TransactionType.Income, r.AmountMinor))),
                g.Key.ToUpperInvariant()))
            .OrderBy(m => m.Currency, StringComparer.Ordinal)
            .ToList();

        var cashBalances = SumByCurrency(rows);
        var unassignedBalances = SumByCurrency(rows.Where(r => r.IsUnassigned));

        // A stable two-currency response prevents the UI from changing shape when one
        // currency has no activity yet.
        foreach (var currency in new[] { "KHR", "USD" })
        {
            if (cashBalances.All(m => m.Currency != currency)) cashBalances.Add(new Money(0, currency));
            if (unassignedBalances.All(m => m.Currency != currency)) unassignedBalances.Add(new Money(0, currency));
        }

        return new WalletOverviewDto(
            wallets,
            cashBalances.OrderBy(m => m.Currency, StringComparer.Ordinal).ToList(),
            unassignedBalances.OrderBy(m => m.Currency, StringComparer.Ordinal).ToList());
    }

    public async Task<WalletDto?> UpdateAsync(long userId, long id, UpdateWalletDto dto)
    {
        var w = await _db.Wallets.FirstOrDefaultAsync(x => x.Id == id && x.UserId == userId);
        if (w is null) return null;
        if (string.IsNullOrWhiteSpace(dto.Name))
            throw new ArgumentException("Name is required");
        if (dto.Name.Trim().Length > 100)
            throw new ArgumentException("Name cannot exceed 100 characters");
        w.Name = dto.Name.Trim();
        w.Icon = string.IsNullOrWhiteSpace(dto.Icon) ? w.Icon : dto.Icon.Trim();
        await _db.SaveChangesAsync();
        // Re-list is overkill for one wallet; balances refreshed on next list fetch.
        return new WalletDto(w.Id, w.Name, w.Icon, new List<Money>());
    }

    public async Task<bool> DeleteAsync(long userId, long id)
    {
        var w = await _db.Wallets.FirstOrDefaultAsync(x => x.Id == id && x.UserId == userId);
        if (w is null) return false;
        // Removing a transfer would rewrite the surviving wallet's historical balance.
        var hasTransfers = await _db.Transfers.AnyAsync(t =>
            t.UserId == userId && (t.FromWalletId == id || t.ToWalletId == id));
        if (hasTransfers)
            throw new ArgumentException("A wallet with transfer history cannot be deleted");

        var assigned = await _db.Transactions
            .Where(t => t.UserId == userId && t.WalletId == id)
            .ToListAsync();
        foreach (var t in assigned) t.WalletId = null;

        _db.Wallets.Remove(w);
        await _db.SaveChangesAsync();
        return true;
    }

    public async Task<TransferDto> CreateTransferAsync(long userId, CreateTransferDto dto)
    {
        await using var dbTransaction = await _db.Database.BeginTransactionAsync(IsolationLevel.Serializable);
        var currency = CurrencyRules.Normalize(dto.Currency);
        if (!CurrencyRules.IsSupported(currency))
            throw new ArgumentException($"Unsupported currency '{dto.Currency}'");
        if (dto.AmountMinor <= 0)
            throw new ArgumentException("AmountMinor must be positive");
        if (dto.FromWalletId == dto.ToWalletId)
            throw new ArgumentException("Cannot transfer to the same wallet");

        var owned = await _db.Wallets
            .Where(w => w.UserId == userId && (w.Id == dto.FromWalletId || w.Id == dto.ToWalletId))
            .CountAsync();
        if (owned != 2) throw new ArgumentException("Invalid wallet");

        // Overdraw guard: don't let a transfer pull more than the source wallet holds in
        // that currency. (Wallets can otherwise go negative since transactions are unguarded.)
        var sourceBalance = await WalletBalanceAsync(dto.FromWalletId, currency);
        if (dto.AmountMinor > sourceBalance)
            throw new ArgumentException("Insufficient balance in the source wallet");

        var t = new Transfer
        {
            UserId = userId,
            FromWalletId = dto.FromWalletId,
            ToWalletId = dto.ToWalletId,
            AmountMinor = dto.AmountMinor,
            Currency = currency,
            Note = dto.Note,
            OccurredAt = DateTime.UtcNow,
            CreatedAt = DateTime.UtcNow
        };
        _db.Transfers.Add(t);
        await _db.SaveChangesAsync();
        await dbTransaction.CommitAsync();
        return new TransferDto(t.Id, t.FromWalletId, t.ToWalletId, new Money(t.AmountMinor, t.Currency), t.Note, t.OccurredAt);
    }

    /// <summary>Current balance of one wallet in one currency (txns ± transfers).</summary>
    private async Task<long> WalletBalanceAsync(long walletId, string currency)
    {
        var txn = await _db.Transactions
            .Where(t => t.WalletId == walletId && t.Currency == currency)
            .GroupBy(t => t.Type)
            .Select(g => new { Type = g.Key, Sum = g.Sum(x => x.AmountMinor) })
            .ToListAsync();
        long bal = 0;
        foreach (var r in txn) bal += r.Type == TransactionType.Income ? r.Sum : -r.Sum;

        bal += await _db.Transfers.Where(t => t.ToWalletId == walletId && t.Currency == currency)
            .SumAsync(t => (long?)t.AmountMinor) ?? 0;
        bal -= await _db.Transfers.Where(t => t.FromWalletId == walletId && t.Currency == currency)
            .SumAsync(t => (long?)t.AmountMinor) ?? 0;
        return bal;
    }

    /// <summary>Transactions assigned to one wallet (newest first). Null if the wallet isn't
    /// the user's or shared with them.</summary>
    public async Task<IReadOnlyList<WalletActivityDto>?> GetTransactionsAsync(long userId, long walletId)
    {
        var owns = await _db.Wallets.AnyAsync(w => w.Id == walletId && w.UserId == userId);
        var shared = await _db.WalletShares.AnyAsync(ws => ws.WalletId == walletId && ws.UserId == userId);
        if (!owns && !shared) return null;

        var transactions = await _db.Transactions
            .Where(t => t.WalletId == walletId)
            .Select(t => new WalletActivityDto(
                $"transaction:{t.Id}",
                t.Type == TransactionType.Income ? "Deposit" : "Withdrawal",
                new Money(t.AmountMinor, t.Currency),
                t.Category != null ? t.Category.NameKh : null,
                t.Note,
                t.OccurredAt))
            .ToListAsync();

        var transfers = await _db.Transfers
            .Where(t => t.FromWalletId == walletId || t.ToWalletId == walletId)
            .Select(t => new WalletActivityDto(
                $"transfer:{t.Id}:{(t.ToWalletId == walletId ? "in" : "out")}",
                t.ToWalletId == walletId ? "TransferIn" : "TransferOut",
                new Money(t.AmountMinor, t.Currency),
                null,
                t.Note,
                t.OccurredAt))
            .ToListAsync();

        return transactions.Concat(transfers)
            .OrderByDescending(a => a.OccurredAt)
            .ThenByDescending(a => a.Key, StringComparer.Ordinal)
            .ToList();
    }

    public async Task<bool> ShareAsync(long userId, long walletId, string targetUsername)
    {
        if (string.IsNullOrWhiteSpace(targetUsername))
            throw new ArgumentException("Username is required");
        var owns = await _db.Wallets.AnyAsync(w => w.Id == walletId && w.UserId == userId);
        if (!owns) throw new ArgumentException("Wallet not found or not yours");

        // targetUsername could be with or without @
        targetUsername = targetUsername.Trim().TrimStart('@');
        var targetUser = await _db.Users.FirstOrDefaultAsync(u => u.Username == targetUsername);
        if (targetUser is null) throw new ArgumentException($"User @{targetUsername} not found");

        if (targetUser.Id == userId) throw new ArgumentException("Cannot share with yourself");

        var exists = await _db.WalletShares.AnyAsync(ws => ws.WalletId == walletId && ws.UserId == targetUser.Id);
        if (exists) return true; // Already shared

        _db.WalletShares.Add(new WalletShare
        {
            WalletId = walletId,
            UserId = targetUser.Id,
            Role = "Editor",
            SharedAt = DateTime.UtcNow
        });
        await _db.SaveChangesAsync();
        return true;
    }
}

