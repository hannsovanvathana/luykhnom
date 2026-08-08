using LuyKnhom.Api.Data;
using LuyKnhom.Api.Dtos;
using LuyKnhom.Api.Entities;
using Microsoft.EntityFrameworkCore;

namespace LuyKnhom.Api.Services;

public interface ITontineService
{
    Task<TontineDto> CreateAsync(long userId, CreateTontineDto dto);
    Task<IReadOnlyList<TontineDto>> ListAsync(long userId);
    Task<TontineDto?> GetAsync(long userId, long id);
    Task<TontineDto?> AdvanceRoundAsync(long userId, long id);
    Task<bool> DeleteAsync(long userId, long id);
}

public class TontineService : ITontineService
{
    private readonly AppDbContext _db;
    public TontineService(AppDbContext db) => _db = db;

    public async Task<TontineDto> CreateAsync(long userId, CreateTontineDto dto)
    {
        if (string.IsNullOrWhiteSpace(dto.Name))
            throw new ArgumentException("Name is required");
        if (dto.Name.Trim().Length > 100)
            throw new ArgumentException("Name cannot exceed 100 characters");
        var currency = CurrencyRules.Normalize(dto.Currency);
        if (!CurrencyRules.IsSupported(currency))
            throw new ArgumentException($"Unsupported currency '{dto.Currency}'");
        if (dto.ContributionMinor <= 0)
            throw new ArgumentException("ContributionMinor must be positive");

        var names = (dto.MemberNames ?? new List<string>())
            .Select(n => n?.Trim() ?? "")
            .Where(n => n.Length > 0)
            .ToList();
        if (names.Count < 2)
            throw new ArgumentException("A tontine needs at least 2 members");
        if (names.Any(n => n.Length > 100))
            throw new ArgumentException("Member names cannot exceed 100 characters");
        if (dto.IntervalDays > 3650)
            throw new ArgumentException("IntervalDays cannot exceed 3650");

        var tontine = new Tontine
        {
            UserId = userId,
            Name = dto.Name.Trim(),
            ContributionMinor = dto.ContributionMinor,
            Currency = currency,
            IntervalDays = dto.IntervalDays <= 0 ? 30 : dto.IntervalDays,
            StartDate = dto.StartDate == default ? FinanceCalendar.ToLocal(DateTime.UtcNow).Date : dto.StartDate,
            CurrentRound = 1,
            CreatedAt = DateTime.UtcNow,
            Members = names.Select((n, i) => new TontineMember
            {
                Name = n,
                PayoutOrder = i + 1,
                HasReceivedPayout = false
            }).ToList()
        };

        _db.Tontines.Add(tontine);
        await _db.SaveChangesAsync();
        return Map(tontine);
    }

    public async Task<IReadOnlyList<TontineDto>> ListAsync(long userId)
    {
        var rows = await _db.Tontines
            .Include(t => t.Members)
            .Where(t => t.UserId == userId)
            .OrderByDescending(t => t.CreatedAt)
            .ToListAsync();
        return rows.Select(Map).ToList();
    }

    public async Task<TontineDto?> GetAsync(long userId, long id)
    {
        var t = await _db.Tontines
            .Include(x => x.Members)
            .FirstOrDefaultAsync(x => x.Id == id && x.UserId == userId);
        return t is null ? null : Map(t);
    }

    public async Task<TontineDto?> AdvanceRoundAsync(long userId, long id)
    {
        var t = await _db.Tontines
            .Include(x => x.Members)
            .FirstOrDefaultAsync(x => x.Id == id && x.UserId == userId);
        if (t is null) return null;

        if (t.CurrentRound > t.Members.Count)
            return Map(t); // already complete

        var recipient = t.Members.FirstOrDefault(m => m.PayoutOrder == t.CurrentRound);
        if (recipient is not null) recipient.HasReceivedPayout = true;
        t.CurrentRound += 1;

        await _db.SaveChangesAsync();
        return Map(t);
    }

    public async Task<bool> DeleteAsync(long userId, long id)
    {
        var t = await _db.Tontines
            .Include(x => x.Members)
            .FirstOrDefaultAsync(x => x.Id == id && x.UserId == userId);
        if (t is null) return false;

        _db.TontineMembers.RemoveRange(t.Members);
        _db.Tontines.Remove(t);
        await _db.SaveChangesAsync();
        return true;
    }

    private static TontineDto Map(Tontine t)
    {
        var memberCount = t.Members.Count;
        var isComplete = t.CurrentRound > memberCount;
        var next = t.Members.FirstOrDefault(m => m.PayoutOrder == t.CurrentRound);
        DateTime? nextDue = isComplete ? null : t.StartDate.AddDays((long)(t.CurrentRound - 1) * t.IntervalDays);

        var members = t.Members
            .OrderBy(m => m.PayoutOrder)
            .Select(m => new TontineMemberDto(m.Id, m.Name, m.PayoutOrder, m.HasReceivedPayout))
            .ToList();

        return new TontineDto(
            t.Id,
            t.Name,
            new Money(t.ContributionMinor, t.Currency),
            new Money(t.ContributionMinor * memberCount, t.Currency),
            t.IntervalDays,
            t.StartDate,
            t.CurrentRound,
            memberCount,
            isComplete,
            next?.Name,
            nextDue,
            members);
    }
}
