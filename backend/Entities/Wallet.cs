namespace LuyKnhom.Api.Entities;

/// <summary>
/// A place money lives — Cash, ABA, Wing, Bakong, etc. A wallet is currency-agnostic;
/// its balance is computed per currency from the transactions + transfers assigned to it.
/// </summary>
public class Wallet
{
    public long Id { get; set; }

    public long UserId { get; set; }
    public User User { get; set; } = null!;

    public string Name { get; set; } = null!;

    /// <summary>Icon keyword used by the UI (e.g. "cash", "bank", "wallet").</summary>
    public string Icon { get; set; } = "wallet";

    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
}
