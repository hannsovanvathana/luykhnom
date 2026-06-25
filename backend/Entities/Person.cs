namespace LuyKnhom.Api.Entities;

/// <summary>
/// A contact the user tracks debts with.
/// </summary>
public class Person
{
    public long Id { get; set; }

    public long UserId { get; set; }
    public User User { get; set; } = null!;

    public string Name { get; set; } = string.Empty;
    public string? Phone { get; set; }
    public long? TelegramUserId { get; set; }

    /// <summary>Optional Bakong account id (name@bank) for collecting from this person.</summary>
    public string? BakongAccountId { get; set; }

    public ICollection<Debt> Debts { get; set; } = new List<Debt>();
}
