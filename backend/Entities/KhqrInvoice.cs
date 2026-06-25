namespace LuyKnhom.Api.Entities;

/// <summary>
/// A generated Bakong KHQR invoice. Md5 is the Bakong payment lookup key (unique).
/// </summary>
public class KhqrInvoice
{
    public long Id { get; set; }

    public long UserId { get; set; }
    public User User { get; set; } = null!;

    public long? DebtId { get; set; }
    public Debt? Debt { get; set; }

    public long AmountMinor { get; set; }
    public string Currency { get; set; } = "KHR";

    /// <summary>MD5 hash of the QR payload, unique — used for Bakong payment lookup.</summary>
    public string Md5 { get; set; } = string.Empty;

    public string QrString { get; set; } = string.Empty;
    public KhqrStatus Status { get; set; } = KhqrStatus.Pending;
    public DateTime ExpiresAt { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
}
