namespace LuyKnhom.Api.Entities;

/// <summary>
/// A social-obligation gift (គ្រឿងជំនួន / ចំណងដៃ) given to or received from a contact at a
/// wedding, funeral, housewarming, etc. Unlike a <see cref="Debt"/> (a tracked cash transfer),
/// a gift is a REAL expense (given) or income (received) — so it posts a normal, non-transfer
/// transaction and counts toward the P&amp;L. Reciprocity is computed per <see cref="Person"/>.
/// </summary>
public class Gift
{
    public long Id { get; set; }

    public long UserId { get; set; }
    public User User { get; set; } = null!;

    public long PersonId { get; set; }
    public Person Person { get; set; } = null!;

    public GiftDirection Direction { get; set; }

    /// <summary>Amount in integer minor units (BIGINT).</summary>
    public long AmountMinor { get; set; }

    public string Currency { get; set; } = "KHR";

    /// <summary>Exchange-rate snapshot at the time of the gift (hard rule #1).</summary>
    public decimal RateSnapshot { get; set; } = 1m;

    public SocialEventType EventType { get; set; } = SocialEventType.Other;

    /// <summary>Optional free-text occasion label, e.g. "មង្គលការ សុខ".</summary>
    public string? EventName { get; set; }

    public DateTime Date { get; set; } = DateTime.UtcNow;

    public string? Note { get; set; }

    /// <summary>
    /// The income/expense transaction this gift posted. Reversed when the gift is deleted.
    /// </summary>
    public long? TransactionId { get; set; }

    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
}
