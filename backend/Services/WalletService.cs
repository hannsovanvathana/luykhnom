using LuyKnhom.Api.Data;
using LuyKnhom.Api.Dtos;
using LuyKnhom.Api.Entities;
using Microsoft.EntityFrameworkCore;

namespace LuyKnhom.Api.Services;

public interface IWalletService
{
    Task<WalletDto> CreateAsync(long userId, CreateWalletDto dto);
    Task<IReadOnlyList<WalletDto>> ListAsync(long userId);
    Task<WalletDto?> UpdateAsync(long userId, long id, UpdateWalletDto dto);
    Task<bool> DeleteAsync(long userId, long id);
    Task<TransferDto> CreateTransferAsync(long userId, CreateTransferDto dto);
}

public class WalletService : IWalletService
{
    private readonly AppDbContext _db;
    public WalletService(AppDbContext db) => _db = db;

    public async Task<WalletDto> CreateAsync(long userId, CreateWalletDto dto)
    {
        if (string.IsNullOrWhiteSpace(dto.Name))
            throw new ArgumentException("Name is required");
        var w = new Wallet
        {
            UserId = userId,
            Name = dto.Name.Trim(),
            Icon = string.IsNullOrWhiteSpace(dto.Icon) ? "wallet" : dto.Icon.Trim(),
            CreatedAt = DateTime.UtcNow
        };
        _db.Wallets.Add(w);
        await _db.SaveChangesAsync();
        return new WalletDto(w.Id, w.Name, w.Icon, new List<Money> { new(0, "KHR") });
    }

    public async Task<IReadOnlyList<WalletDto>> ListAsync(long userId)
    {
        var wallets = await _db.Wallets
            .Where(w => w.UserId == userId)
            .OrderBy(w => w.CreatedAt)
            .ToListAsync();
        if (wallets.Count == 0) return new List<WalletDto>();

        var txnRows = await _db.Transactions
            .Where(t => t.UserId == userId && t.WalletId != null)
            .GroupBy(t => new { t.WalletId, t.Currency, t.Type })
            .Select(g => new { g.Key.WalletId, g.Key.Currency, g.Key.Type, Sum = g.Sum(x => x.AmountMinor) })
            .ToListAsync();

        var trIn = await _db.Transfers
            .Where(t => t.UserId == userId)
            .GroupBy(t => new { t.ToWalletId, t.Currency })
            .Select(g => new { WalletId = g.Key.ToWalletId, g.Key.Currency, Sum = g.Sum(x => x.AmountMinor) })
            .ToListAsync();

        var trOut = await _db.Transfers
            .Where(t => t.UserId == userId)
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
            result.Add(new WalletDto(w.Id, w.Name, w.Icon, balances));
        }
        return result;
    }

    public async Task<WalletDto?> UpdateAsync(long userId, long id, UpdateWalletDto dto)
    {
        var w = await _db.Wallets.FirstOrDefaultAsync(x => x.Id == id && x.UserId == userId);
        if (w is null) return null;
        if (string.IsNullOrWhiteSpace(dto.Name))
            throw new ArgumentException("Name is required");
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
        // No FK on these columns — clean up references manually.
        var transfers = await _db.Transfers
            .Where(t => t.UserId == userId && (t.FromWalletId == id || t.ToWalletId == id))
            .ToListAsync();
        _db.Transfers.RemoveRange(transfers);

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
        return new TransferDto(t.Id, t.FromWalletId, t.ToWalletId, new Money(t.AmountMinor, t.Currency), t.Note, t.OccurredAt);
    }
}
