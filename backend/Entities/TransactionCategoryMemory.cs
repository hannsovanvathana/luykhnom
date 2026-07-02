namespace LuyKnhom.Api.Entities;

/// <summary>
/// Remembers which category a user usually assigns to a specific keyword/merchant.
/// Used for smart auto-suggestion during quick-add and receipt scanning.
/// </summary>
public class TransactionCategoryMemory
{
    public long Id { get; set; }

    public long UserId { get; set; }
    public User User { get; set; } = null!;

    /// <summary>Normalized keyword (lowercase, trimmed). E.g. "កាហ្វេ", "coffee".</summary>
    public string Keyword { get; set; } = string.Empty;

    public long CategoryId { get; set; }
    public Category Category { get; set; } = null!;

    /// <summary>How many times the user has manually chosen this category for this keyword.</summary>
    public int HitCount { get; set; } = 1;

    public DateTime LastUsedAt { get; set; } = DateTime.UtcNow;
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
}