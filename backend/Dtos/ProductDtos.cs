namespace LuyKnhom.Api.Dtos;

public record ProductDto(
    long Id,
    string Name,
    long PriceMinor,
    string Currency,
    long? CategoryId,
    string? CategoryNameKh,
    bool HasImage,
    DateTime CreatedAt);

/// <summary>Base64Image: raw base64 (no data-URL prefix); compressed server-side.
/// On update, null keeps the existing photo.</summary>
public record SaveProductDto(
    string Name,
    long PriceMinor,
    string Currency,
    long? CategoryId,
    string? Base64Image);
