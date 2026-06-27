namespace LuyKnhom.Api.Entities;

/// <summary>
/// A (partial) payment against a debt. Amount in integer minor units.
/// </summary>
public class DebtPayment
{
    public long Id { get; set; }

    public long DebtId { get; set; }
    public Debt Debt { get; set; } = null!;

    public long AmountMinor { get; set; }
    public string Currency { get; set; } = "KHR";

    /// <summary>MD5 of a KHQR invoice if the payment came from one.</summary>
    public string? KhqrMd5 { get; set; }

    public DateTime PaidAt { get; set; } = DateTime.UtcNow;
    public string? Note { get; set; }

    /// <summary>The income/expense Transaction this payment posted (so deleting the
    /// payment also reverses it). Null for legacy payments made before this linkage.</summary>
    public long? TransactionId { get; set; }

    public string? ReceiptImage { get; set; }
    public PaymentVerificationStatus VerificationStatus { get; set; } = PaymentVerificationStatus.Approved;
    public DateTime? VerifiedAt { get; set; }
}
