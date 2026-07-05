namespace LuyKnhom.Api.Dtos;

public record ProductDto(
    long Id,
    string Name,
    long PriceMinor,
    string Currency,
    long? CategoryId,
    string? CategoryNameKh,
    bool HasImage,
    DateTime CreatedAt,
    int ImageCount = 0);

/// <summary>
/// Base64 images are raw base64 (no data-URL prefix); compressed server-side.
/// - Base64Images (preferred): the FULL desired set of up to 3 photos — the product's
///   images are replaced with exactly this list. Sent on every save from the app.
/// - Base64Image (legacy single): used by older callers/the bot; sets slot 1 only,
///   and null keeps the existing photos.
/// </summary>
public record SaveProductDto(
    string Name,
    long PriceMinor,
    string Currency,
    long? CategoryId,
    string? Base64Image,
    List<string>? Base64Images = null);

/// <summary>Enhance a product photo to a clean white-background studio image.</summary>
public record EnhanceImageDto(string Base64Image);
public record EnhanceImageResultDto(string Base64Image);
