using System.Text.Json;
using LuyKnhom.Api.Data;
using LuyKnhom.Api.Dtos;
using LuyKnhom.Api.Entities;
using Microsoft.EntityFrameworkCore;

namespace LuyKnhom.Api.Services;

public interface IUserPreferenceService
{
    Task<UserPreferenceDto> GetAsync(long userId);
    Task<UserPreferenceDto> UpdateAsync(long userId, UpdateUserPreferenceDto dto);

    /// <summary>The user's preset buttons; when none are saved, derives them from the
    /// user's most frequent recent expenses, falling back to sensible defaults.</summary>
    Task<IReadOnlyList<PresetDto>> GetPresetsAsync(long userId);
}

public class UserPreferenceService : IUserPreferenceService
{
    private const int MaxPresets = 8;
    private static readonly JsonSerializerOptions JsonOpts = new(JsonSerializerDefaults.Web);

    // Shown to brand-new users with no history and no saved presets.
    private static readonly PresetDto[] DefaultPresets =
    [
        new("កាហ្វេ", 4000, "KHR"),
        new("អាហារ", 8000, "KHR"),
        new("សាំង", 10000, "KHR"),
        new("ទឹក", 2000, "KHR"),
    ];

    private readonly AppDbContext _db;
    private readonly ILogger<UserPreferenceService> _log;

    public UserPreferenceService(AppDbContext db, ILogger<UserPreferenceService> log)
    {
        _db = db;
        _log = log;
    }

    public async Task<UserPreferenceDto> GetAsync(long userId)
    {
        var pref = await _db.UserPreferences.AsNoTracking().FirstOrDefaultAsync(p => p.UserId == userId);
        return ToDto(pref);
    }

    public async Task<UserPreferenceDto> UpdateAsync(long userId, UpdateUserPreferenceDto dto)
    {
        var pref = await _db.UserPreferences.FirstOrDefaultAsync(p => p.UserId == userId);
        if (pref is null)
        {
            pref = new UserPreference { UserId = userId };
            _db.UserPreferences.Add(pref);
        }

        if (dto.Presets is not null)
        {
            var cleaned = dto.Presets
                .Where(p => !string.IsNullOrWhiteSpace(p.Label) && p.AmountMinor > 0 && CurrencyRules.IsSupported(CurrencyRules.Normalize(p.Currency)))
                .Select(p => new PresetDto(p.Label.Trim()[..Math.Min(p.Label.Trim().Length, 30)], p.AmountMinor, CurrencyRules.Normalize(p.Currency)))
                .Take(MaxPresets)
                .ToList();
            pref.DailyPresetsJson = cleaned.Count > 0 ? JsonSerializer.Serialize(cleaned, JsonOpts) : null;
        }

        if (dto.ClearDailyLimit) pref.DailyLimitMinor = null;
        else if (dto.DailyLimitMinor is { } limit)
        {
            if (limit <= 0) throw new ArgumentException("DailyLimitMinor must be positive");
            pref.DailyLimitMinor = limit;
        }

        if (dto.DigestHour is { } hour)
        {
            if (hour is < 0 or > 23) throw new ArgumentException("DigestHour must be 0–23");
            pref.DigestHour = hour;
        }

        if (dto.EnableDailyDigest is { } enable) pref.EnableDailyDigest = enable;

        pref.UpdatedAt = DateTime.UtcNow;
        await _db.SaveChangesAsync();
        return ToDto(pref);
    }

    public async Task<IReadOnlyList<PresetDto>> GetPresetsAsync(long userId)
    {
        var pref = await _db.UserPreferences.AsNoTracking().FirstOrDefaultAsync(p => p.UserId == userId);
        var saved = ParsePresets(pref?.DailyPresetsJson);
        if (saved.Count > 0) return saved;

        // No saved presets — derive from the user's own habits: the most frequent
        // expense notes of the last 30 days, each with its most recent amount.
        var since = DateTime.UtcNow.AddDays(-30);
        var derived = await _db.Transactions
            .Where(t => t.UserId == userId && t.Type == TransactionType.Expense && !t.IsTransfer
                        && t.Note != null && t.Note != "" && t.OccurredAt >= since)
            .GroupBy(t => new { t.Note, t.Currency })
            .Select(g => new
            {
                g.Key.Note,
                g.Key.Currency,
                Count = g.Count(),
                LastAmount = g.OrderByDescending(t => t.Id).Select(t => t.AmountMinor).First(),
            })
            .OrderByDescending(x => x.Count)
            .Take(4)
            .ToListAsync();

        if (derived.Count > 0)
            return derived.Select(d => new PresetDto(d.Note!, d.LastAmount, d.Currency)).ToList();

        return DefaultPresets;
    }

    private UserPreferenceDto ToDto(UserPreference? pref) => new(
        ParsePresets(pref?.DailyPresetsJson),
        pref?.DailyLimitMinor,
        pref?.DigestHour ?? 21,
        pref?.EnableDailyDigest ?? true);

    private List<PresetDto> ParsePresets(string? json)
    {
        if (string.IsNullOrWhiteSpace(json)) return [];
        try
        {
            return JsonSerializer.Deserialize<List<PresetDto>>(json, JsonOpts) ?? [];
        }
        catch (JsonException ex)
        {
            _log.LogWarning(ex, "Corrupt DailyPresetsJson; treating as empty");
            return [];
        }
    }
}
