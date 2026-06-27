namespace LuyKnhom.Api.Entities;

/// <summary>
/// Money owed (receivable) or owing (payable). Principal in integer minor units.
/// </summary>
public class Debt
{
    public long Id { get; set; }

    public long UserId { get; set; }
    public User User { get; set; } = null!;

    public long PersonId { get; set; }
    public Person Person { get; set; } = null!;

    public DebtDirection Direction { get; set; }

    /// <summary>Principal in minor units (BIGINT).</summary>
    public long PrincipalMinor { get; set; }

    public string Currency { get; set; } = "KHR";

    public DateTime? DueDate { get; set; }
    public DebtStatus Status { get; set; } = DebtStatus.Pending;
    public string? Note { get; set; }
    public DateTime? LastRemindedAt { get; set; }
    
    /// <summary>Percentage penalty per week if overdue (e.g. 0.05 for 5%)</summary>
    public decimal PenaltyRate { get; set; } = 0;
    
    /// <summary>True if this debt is an installment chunk</summary>
    public bool IsInstallment { get; set; } = false;

    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;

    public ICollection<DebtPayment> Payments { get; set; } = new List<DebtPayment>();
}
