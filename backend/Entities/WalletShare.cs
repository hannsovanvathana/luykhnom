namespace LuyKnhom.Api.Entities;

/// <summary>
/// Represents a user who has been granted access to another user's wallet.
/// </summary>
public class WalletShare
{
    public long Id { get; set; }

    public long WalletId { get; set; }
    public Wallet Wallet { get; set; } = null!;

    public long UserId { get; set; }
    public User User { get; set; } = null!;

    /// <summary>Role of the shared user: 'Viewer', 'Editor', 'Admin'</summary>
    public string Role { get; set; } = "Editor";

    public DateTime SharedAt { get; set; } = DateTime.UtcNow;
}
