namespace LuyKnhom.Api.Entities;

/// <summary>
/// A user's saved product: photo + fixed price + category. Teach once, then a photo
/// of the product (bot or app) logs the expense with the known price/category.
/// Photo is stored pre-compressed (max 1280px JPEG), same policy as TransactionImage.
/// </summary>
public class Product
{
    public long Id { get; set; }

    public long UserId { get; set; }
    public User User { get; set; } = null!;

    public string Name { get; set; } = string.Empty;

    /// <summary>Minor units: KHR = riel, USD = cents.</summary>
    public long PriceMinor { get; set; }
    public string Currency { get; set; } = "KHR";

    public long? CategoryId { get; set; }
    public Category? Category { get; set; }

    // Up to 3 photos per product. Slot 1 (ImageData) stays the primary — it's what the
    // bot's photo recognition and the list thumbnail use; slots 2–3 are extra angles.
    public byte[]? ImageData { get; set; }
    public string? ImageContentType { get; set; }
    public byte[]? ImageData2 { get; set; }
    public string? ImageContentType2 { get; set; }
    public byte[]? ImageData3 { get; set; }
    public string? ImageContentType3 { get; set; }

    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;
}
