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

    /// <summary>Debtor's Telegram @username (without @). Reference/display only — a bot
    /// cannot DM by username; the numeric TelegramUserId (captured via the share link) is
    /// what enables direct messages.</summary>
    public string? TelegramUsername { get; set; }

    /// <summary>Optional Bakong account id (name@bank) for collecting from this person.</summary>
    public string? BakongAccountId { get; set; }

    /// <summary>Trust score from 0-1000. 1000 is perfect.</summary>
    public int TrustScore { get; set; } = 1000;

    public ICollection<Debt> Debts { get; set; } = new List<Debt>();
}
