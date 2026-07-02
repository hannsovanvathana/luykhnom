namespace LuyKnhom.Api.Entities;

/// <summary>
/// The (compressed) receipt photo attached to a transaction. Kept in its own table
/// so list queries over Transactions never drag image bytes along. One image per
/// transaction; re-uploading replaces it. Stored pre-compressed (max 1280px JPEG).
/// </summary>
public class TransactionImage
{
    public long Id { get; set; }

    public long TransactionId { get; set; }
    public Transaction Transaction { get; set; } = null!;

    public byte[] Data { get; set; } = [];
    public string ContentType { get; set; } = "image/jpeg";
    public int SizeBytes { get; set; }

    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
}
