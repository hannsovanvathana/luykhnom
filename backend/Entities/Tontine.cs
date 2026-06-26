namespace LuyKnhom.Api.Entities;

/// <summary>
/// A rotating savings group (ROSCA / ឆេតៀម · "play tong tin"). Each round every
/// member contributes <see cref="ContributionMinor"/>; one member receives the
/// pooled pot, in <see cref="TontineMember.PayoutOrder"/>. Round N pays the member
/// whose PayoutOrder == N.
/// </summary>
public class Tontine
{
    public long Id { get; set; }

    public long UserId { get; set; }
    public User User { get; set; } = null!;

    public string Name { get; set; } = null!;

    /// <summary>Per-member, per-round contribution in minor units.</summary>
    public long ContributionMinor { get; set; }

    public string Currency { get; set; } = "KHR";

    /// <summary>Days between rounds (e.g. 30 = monthly, 7 = weekly).</summary>
    public int IntervalDays { get; set; } = 30;

    public DateTime StartDate { get; set; }

    /// <summary>1-based current round. When it exceeds the member count the cycle is complete.</summary>
    public int CurrentRound { get; set; } = 1;

    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;

    public ICollection<TontineMember> Members { get; set; } = new List<TontineMember>();
}
