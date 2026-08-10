using LuyKnhom.Api.Data;
using LuyKnhom.Api.Dtos;
using LuyKnhom.Api.Entities;
using Microsoft.EntityFrameworkCore;

namespace LuyKnhom.Api.Services;

public interface IPersonService
{
    Task<PersonDto> CreateAsync(long userId, CreatePersonDto dto);
    Task<IReadOnlyList<PersonDto>> ListAsync(long userId);
    Task<PersonDto?> GetAsync(long userId, long id);
    Task<PersonDto?> UpdateAsync(long userId, long id, UpdatePersonDto dto);
    Task<bool> DeleteAsync(long userId, long id);
}

public class PersonService : IPersonService
{
    private readonly AppDbContext _db;
    public PersonService(AppDbContext db) => _db = db;

    public async Task<PersonDto> CreateAsync(long userId, CreatePersonDto dto)
    {
        if (string.IsNullOrWhiteSpace(dto.Name))
            throw new ArgumentException("Name is required");
        var p = new Person
        {
            UserId = userId,
            Name = dto.Name.Trim(),
            Phone = dto.Phone,
            BakongAccountId = BakongAccountRules.NormalizeOptional(dto.BakongAccountId),
            TelegramUserId = dto.TelegramUserId,
            TelegramUsername = NormalizeUsername(dto.TelegramUsername)
        };
        _db.Persons.Add(p);
        await _db.SaveChangesAsync();
        return Map(p);
    }

    public async Task<IReadOnlyList<PersonDto>> ListAsync(long userId) =>
        await _db.Persons.Where(p => p.UserId == userId)
            .OrderBy(p => p.Name)
            .Select(p => new PersonDto(p.Id, p.Name, p.Phone, p.BakongAccountId, p.TelegramUserId, p.TelegramUsername))
            .ToListAsync();

    public async Task<PersonDto?> GetAsync(long userId, long id)
    {
        var p = await _db.Persons.FirstOrDefaultAsync(x => x.Id == id && x.UserId == userId);
        return p is null ? null : Map(p);
    }

    public async Task<PersonDto?> UpdateAsync(long userId, long id, UpdatePersonDto dto)
    {
        var p = await _db.Persons.FirstOrDefaultAsync(x => x.Id == id && x.UserId == userId);
        if (p is null) return null;
        if (string.IsNullOrWhiteSpace(dto.Name))
            throw new ArgumentException("Name is required");
        p.Name = dto.Name.Trim();
        p.Phone = dto.Phone;
        p.BakongAccountId = BakongAccountRules.NormalizeOptional(dto.BakongAccountId);
        p.TelegramUserId = dto.TelegramUserId;
        p.TelegramUsername = NormalizeUsername(dto.TelegramUsername);
        await _db.SaveChangesAsync();
        return Map(p);
    }

    /// <summary>Strip a leading '@' and whitespace; empty → null.</summary>
    private static string? NormalizeUsername(string? raw)
    {
        var u = raw?.Trim().TrimStart('@').Trim();
        return string.IsNullOrEmpty(u) ? null : u;
    }

    public async Task<bool> DeleteAsync(long userId, long id)
    {
        var p = await _db.Persons.FirstOrDefaultAsync(x => x.Id == id && x.UserId == userId);
        if (p is null) return false;
        var hasDebts = await _db.Debts.AnyAsync(d => d.PersonId == id);
        if (hasDebts) throw new InvalidOperationException("Cannot delete a person with debts");
        _db.Persons.Remove(p);
        await _db.SaveChangesAsync();
        return true;
    }

    private static PersonDto Map(Person p) =>
        new(p.Id, p.Name, p.Phone, p.BakongAccountId, p.TelegramUserId, p.TelegramUsername);
}
