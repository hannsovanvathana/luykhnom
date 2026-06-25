namespace LuyKnhom.Api.Entities;

/// <summary>
/// Income/expense category. UserId is nullable for system defaults.
/// </summary>
public class Category
{
    public long Id { get; set; }

    /// <summary>Null = system default category available to all users.</summary>
    public long? UserId { get; set; }
    public User? User { get; set; }

    public string NameKh { get; set; } = string.Empty;
    public string NameEn { get; set; } = string.Empty;
    public TransactionType Type { get; set; }
    public string? Icon { get; set; }

    public ICollection<Transaction> Transactions { get; set; } = new List<Transaction>();
}
