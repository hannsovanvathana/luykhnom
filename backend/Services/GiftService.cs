using LuyKnhom.Api.Data;
using LuyKnhom.Api.Dtos;
using LuyKnhom.Api.Entities;
using Microsoft.EntityFrameworkCore;
using System.Data;

namespace LuyKnhom.Api.Services;

public interface IGiftService
{
    Task<GiftDto> CreateAsync(long userId, CreateGiftDto dto);
    Task<IReadOnlyList<GiftDto>> ListAsync(long userId, long? personId);
    Task<IReadOnlyList<GiftReciprocityDto>> GetReciprocityAsync(long userId);
    Task<bool> DeleteAsync(long userId, long id);
}

public class GiftService : IGiftService
{
    private readonly AppDbContext _db;

    public GiftService(AppDbContext db) => _db = db;

    public async Task<GiftDto> CreateAsync(long userId, CreateGiftDto dto)
    {
        await using var dbTransaction = await _db.Database.BeginTransactionAsync(IsolationLevel.Serializable);
        var currency = CurrencyRules.Normalize(dto.Currency);
        if (!CurrencyRules.IsSupported(currency))
            throw new ArgumentException($"Unsupported currency '{dto.Currency}'");
        if (dto.AmountMinor <= 0)
            throw new ArgumentException("AmountMinor must be positive");
        if (dto.EventName?.Length > 100)
            throw new ArgumentException("Event name cannot exceed 100 characters");
        if (dto.Note?.Length > 500)
            throw new ArgumentException("Note cannot exceed 500 characters");

        var person = await ResolvePersonAsync(userId, dto.PersonId, dto.PersonName);

        // A gift is a REAL outflow/inflow (not a transfer like a debt): given = expense,
        // received = income. Post it so balances and the P&L stay correct.
        var usdRate = await _db.Users.Where(u => u.Id == userId)
            .Select(u => (decimal?)u.UsdToKhrRate).FirstOrDefaultAsync();
        var rate = currency == "USD" ? (usdRate is > 0 ? usdRate.Value : 4100m) : 1m;
        var occasion = string.IsNullOrWhiteSpace(dto.EventName) ? EventLabel(dto.EventType) : dto.EventName!.Trim();
        var txn = new Transaction
        {
            UserId = userId,
            Type = dto.Direction == GiftDirection.Given ? TransactionType.Expense : TransactionType.Income,
            AmountMinor = dto.AmountMinor,
            Currency = currency,
            RateSnapshot = rate,
            IsTransfer = false,
            Note = (dto.Direction == GiftDirection.Given ? "អំណោយឱ្យ · " : "អំណោយពី · ") + person.Name +
                   (string.IsNullOrWhiteSpace(occasion) ? "" : " (" + occasion + ")"),
            OccurredAt = dto.Date ?? DateTime.UtcNow,
            CreatedAt = DateTime.UtcNow,
        };
        _db.Transactions.Add(txn);
        await _db.SaveChangesAsync();

        var gift = new Gift
        {
            UserId = userId,
            PersonId = person.Id,
            Direction = dto.Direction,
            AmountMinor = dto.AmountMinor,
            Currency = currency,
            RateSnapshot = rate,
            EventType = dto.EventType,
            EventName = string.IsNullOrWhiteSpace(dto.EventName) ? null : dto.EventName!.Trim(),
            Date = dto.Date ?? DateTime.UtcNow,
            Note = dto.Note,
            TransactionId = txn.Id,
            CreatedAt = DateTime.UtcNow,
        };
        _db.Gifts.Add(gift);
        await _db.SaveChangesAsync();
        await dbTransaction.CommitAsync();

        return Map(gift, person.Name);
    }

    public async Task<IReadOnlyList<GiftDto>> ListAsync(long userId, long? personId)
    {
        var q = _db.Gifts.Where(g => g.UserId == userId);
        if (personId is { } pid) q = q.Where(g => g.PersonId == pid);

        return await q
            .OrderByDescending(g => g.Date).ThenByDescending(g => g.Id)
            .Select(g => new GiftDto(
                g.Id, g.PersonId, g.Person.Name, g.Direction,
                new Money(g.AmountMinor, g.Currency),
                g.EventType, g.EventName, g.Date, g.Note, g.CreatedAt))
            .ToListAsync();
    }

    public async Task<IReadOnlyList<GiftReciprocityDto>> GetReciprocityAsync(long userId)
    {
        // Per person + currency: total given vs received, the net, and the most recent gift.
        var rows = await _db.Gifts
            .Where(g => g.UserId == userId)
            .GroupBy(g => new { g.PersonId, g.Person.Name, g.Currency })
            .Select(grp => new
            {
                grp.Key.PersonId,
                grp.Key.Name,
                grp.Key.Currency,
                Given = grp.Where(x => x.Direction == GiftDirection.Given).Sum(x => (long?)x.AmountMinor) ?? 0,
                Received = grp.Where(x => x.Direction == GiftDirection.Received).Sum(x => (long?)x.AmountMinor) ?? 0,
                LastGiftDate = grp.Max(x => (DateTime?)x.Date)
            })
            .ToListAsync();

        return rows
            .Select(r => new GiftReciprocityDto(
                r.PersonId, r.Name, r.Currency, r.Given, r.Received, r.Received - r.Given, r.LastGiftDate))
            // Show the people you owe socially first (most negative net), then by recency.
            .OrderBy(r => r.NetMinor)
            .ThenByDescending(r => r.LastGiftDate)
            .ToList();
    }

    public async Task<bool> DeleteAsync(long userId, long id)
    {
        var gift = await _db.Gifts.FirstOrDefaultAsync(g => g.Id == id && g.UserId == userId);
        if (gift is null) return false;

        // Reverse the income/expense transaction this gift posted.
        if (gift.TransactionId is { } txnId)
        {
            var txn = await _db.Transactions.FirstOrDefaultAsync(t => t.Id == txnId && t.UserId == userId);
            if (txn is not null) _db.Transactions.Remove(txn);
        }

        _db.Gifts.Remove(gift);
        await _db.SaveChangesAsync();
        return true;
    }

    /// <summary>Find the person by id (validated) or by name (case-insensitive), creating a new
    /// contact when only a name is supplied and none matches.</summary>
    private async Task<Person> ResolvePersonAsync(long userId, long? personId, string? personName)
    {
        if (personId is { } pid)
        {
            var existing = await _db.Persons.FirstOrDefaultAsync(p => p.Id == pid && p.UserId == userId);
            return existing ?? throw new ArgumentException("Invalid person");
        }

        var name = personName?.Trim();
        if (string.IsNullOrWhiteSpace(name))
            throw new ArgumentException("Provide a PersonId or PersonName");
        if (name.Length > 100)
            throw new ArgumentException("Person name cannot exceed 100 characters");

        var byName = await _db.Persons.FirstOrDefaultAsync(p => p.UserId == userId && p.Name == name);
        if (byName is not null) return byName;

        var created = new Person { UserId = userId, Name = name };
        _db.Persons.Add(created);
        await _db.SaveChangesAsync();
        return created;
    }

    private static string EventLabel(SocialEventType type) => type switch
    {
        SocialEventType.Wedding => "មង្គលការ",
        SocialEventType.Funeral => "បុណ្យសព",
        SocialEventType.Housewarming => "ឡើងផ្ទះ",
        SocialEventType.Birthday => "ខួបកំណើត",
        SocialEventType.Monk => "បុណ្យ",
        SocialEventType.NewYear => "ចូលឆ្នាំ",
        SocialEventType.PchumBen => "ភ្ជុំបិណ្ឌ",
        _ => ""
    };

    private static GiftDto Map(Gift g, string personName) =>
        new(g.Id, g.PersonId, personName, g.Direction,
            new Money(g.AmountMinor, g.Currency),
            g.EventType, g.EventName, g.Date, g.Note, g.CreatedAt);
}
