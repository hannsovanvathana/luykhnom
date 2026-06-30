namespace LuyKnhom.Api.Entities;

/// <summary>
/// One User links all auth identities (Telegram now; email/Google later).
/// </summary>
public class User
{
    public long Id { get; set; }

    /// <summary>Telegram numeric user id (from initData).</summary>
    public long? TelegramUserId { get; set; }

    public string DisplayName { get; set; } = string.Empty;
    public string? Username { get; set; }
    public string? LanguageCode { get; set; }

    /// <summary>Bakong account id (name@bank) used to generate KHQR. Set via settings.</summary>
    public string? BakongAccountId { get; set; }

    /// <summary>User-configurable USD→KHR exchange rate (1 USD = N KHR). Used as the
    /// RateSnapshot for new USD transactions and to combine currencies in reports.
    /// DECIMAL(18,6) per the money hard-rule. Defaults to 4100.</summary>
    public decimal UsdToKhrRate { get; set; } = 4100m;

    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;

    public string? DefaultCurrency { get; set; } = "KHR";

    /// <summary>True if the user wants AI to brutally roast them for bad spending.</summary>
    public bool RoastMode { get; set; } = false;

    public int XP { get; set; } = 0;
    public int Level { get; set; } = 1;

    public ICollection<Category> Categories { get; set; } = new List<Category>();
    public ICollection<Transaction> Transactions { get; set; } = new List<Transaction>();
    public ICollection<Person> Persons { get; set; } = new List<Person>();
    public ICollection<Debt> Debts { get; set; } = new List<Debt>();
}
