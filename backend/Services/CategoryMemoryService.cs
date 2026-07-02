using LuyKnhom.Api.Data;
using LuyKnhom.Api.Entities;
using Microsoft.EntityFrameworkCore;

namespace LuyKnhom.Api.Services;

public interface ICategoryMemoryService
{
    /// <summary>Remember that the user filed <paramref name="keyword"/> under this category.
    /// Safe to call on every categorized transaction — upserts and bumps the hit count.</summary>
    Task RecordAsync(long userId, string? keyword, long categoryId);

    /// <summary>The category the user usually assigns to this keyword, or null when unknown.</summary>
    Task<Category?> SuggestAsync(long userId, string? keyword, TransactionType? type = null);
}

public class CategoryMemoryService : ICategoryMemoryService
{
    private readonly AppDbContext _db;
    private readonly ILogger<CategoryMemoryService> _log;

    public CategoryMemoryService(AppDbContext db, ILogger<CategoryMemoryService> log)
    {
        _db = db;
        _log = log;
    }

    public async Task RecordAsync(long userId, string? keyword, long categoryId)
    {
        var key = Normalize(keyword);
        if (key is null) return;

        try
        {
            var row = await _db.TransactionCategoryMemories
                .FirstOrDefaultAsync(m => m.UserId == userId && m.Keyword == key);
            if (row is null)
            {
                _db.TransactionCategoryMemories.Add(new TransactionCategoryMemory
                {
                    UserId = userId,
                    Keyword = key,
                    CategoryId = categoryId,
                });
            }
            else if (row.CategoryId == categoryId)
            {
                row.HitCount++;
                row.LastUsedAt = DateTime.UtcNow;
            }
            else
            {
                // The user changed their mind — switch the mapping and restart the count.
                row.CategoryId = categoryId;
                row.HitCount = 1;
                row.LastUsedAt = DateTime.UtcNow;
            }
            await _db.SaveChangesAsync();
        }
        catch (Exception ex)
        {
            // Learning is best-effort; never let it break transaction creation.
            _log.LogWarning(ex, "Category memory record failed for user {UserId}", userId);
        }
    }

    public async Task<Category?> SuggestAsync(long userId, string? keyword, TransactionType? type = null)
    {
        var key = Normalize(keyword);
        if (key is null) return null;

        var q = _db.TransactionCategoryMemories
            .Include(m => m.Category)
            .Where(m => m.UserId == userId && m.Keyword == key);
        if (type is { } t) q = q.Where(m => m.Category.Type == t);

        var row = await q.OrderByDescending(m => m.HitCount).FirstOrDefaultAsync();
        return row?.Category;
    }

    /// <summary>Lowercase + trimmed, capped to the column length; null when unusable.</summary>
    private static string? Normalize(string? keyword)
    {
        var key = keyword?.Trim().ToLowerInvariant();
        if (string.IsNullOrEmpty(key)) return null;
        return key.Length > 200 ? key[..200] : key;
    }
}
