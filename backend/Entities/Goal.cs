namespace LuyKnhom.Api.Entities;

public class Goal
{
    public long Id { get; set; }

    public long UserId { get; set; }
    public User User { get; set; } = null!;

    public string Title { get; set; } = null!;
    
    /// <summary>Target amount in minor units.</summary>
    public long TargetAmountMinor { get; set; }
    
    /// <summary>Currently saved amount in minor units.</summary>
    public long CurrentAmountMinor { get; set; }
    
    public string Currency { get; set; } = "KHR";

    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public DateTime? TargetDate { get; set; }
}
