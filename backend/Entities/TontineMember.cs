namespace LuyKnhom.Api.Entities;

/// <summary>One member of a <see cref="Tontine"/>, with their turn in the payout rotation.</summary>
public class TontineMember
{
    public long Id { get; set; }

    public long TontineId { get; set; }
    public Tontine Tontine { get; set; } = null!;

    public string Name { get; set; } = null!;

    /// <summary>1-based turn order. The member whose order == the tontine's CurrentRound is next to collect.</summary>
    public int PayoutOrder { get; set; }

    public bool HasReceivedPayout { get; set; }

    /// <summary>Optional link to a tracked contact.</summary>
    public long? PersonId { get; set; }
}
