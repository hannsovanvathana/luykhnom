namespace LuyKnhom.Api.Entities;

/// <summary>
/// Moves money from one wallet to another. Not income or expense — it never affects
/// the monthly totals, only the two wallets' balances.
/// </summary>
public class Transfer
{
    public long Id { get; set; }

    public long UserId { get; set; }
    public User User { get; set; } = null!;

    public long FromWalletId { get; set; }
    public long ToWalletId { get; set; }

    public long AmountMinor { get; set; }
    public string Currency { get; set; } = "KHR";

    public string? Note { get; set; }
    public DateTime OccurredAt { get; set; } = DateTime.UtcNow;
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
}
