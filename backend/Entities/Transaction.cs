namespace LuyKnhom.Api.Entities;

/// <summary>
/// An income or expense record. Amounts are integer minor units (KHR = riel, USD = cents).
/// </summary>
public class Transaction
{
    public long Id { get; set; }

    public long UserId { get; set; }
    public User User { get; set; } = null!;

    public long? CategoryId { get; set; }
    public Category? Category { get; set; }

    /// <summary>Optional wallet this transaction belongs to. Null = unassigned.</summary>
    public long? WalletId { get; set; }

    public TransactionType Type { get; set; }

    /// <summary>Amount in minor units (BIGINT). Never a float.</summary>
    public long AmountMinor { get; set; }

    /// <summary>ISO currency code, CHAR(3): KHR or USD.</summary>
    public string Currency { get; set; } = "KHR";

    /// <summary>Exchange-rate snapshot captured at write time, DECIMAL(18,6).</summary>
    public decimal RateSnapshot { get; set; }

    public string? Note { get; set; }
    public DateTime OccurredAt { get; set; } = DateTime.UtcNow;
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
}
