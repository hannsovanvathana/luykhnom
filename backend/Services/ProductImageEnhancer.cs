using OpenAI.Images;

namespace LuyKnhom.Api.Services;

/// <summary>
/// Turns a raw product snapshot into a clean white-background "studio" product photo
/// using OpenAI's image-edit model (gpt-image-1) with the app's existing OpenAI key.
/// </summary>
public interface IProductImageEnhancer
{
    bool IsEnabled { get; }
    Task<byte[]?> EnhanceAsync(byte[] imageBytes, CancellationToken ct = default);
}

public class ProductImageEnhancer : IProductImageEnhancer
{
    private const string Prompt =
        "Turn this into a clean, professional e-commerce product photo on a plain solid white " +
        "background. Keep the product itself EXACTLY the same — identical shape, label, " +
        "colours and proportions. Remove any background clutter, centre the product, and add " +
        "soft even studio lighting with a subtle natural shadow beneath it. " +
        "CRITICAL — LABEL TEXT: the label text is KHMER (Cambodian, ភាសាខ្មែរ) and/or English. " +
        "Copy every character pixel-faithfully from the original photo. NEVER redraw it as Thai, " +
        "Lao, or any other script, never translate it, and never invent characters. If any text " +
        "cannot be reproduced perfectly, keep that area of the label identical to the original.";

    private readonly ImageClient? _client;
    private readonly ILogger<ProductImageEnhancer> _log;

    public ProductImageEnhancer(IConfiguration config, ILogger<ProductImageEnhancer> log)
    {
        _log = log;
        var apiKey = config["OpenAI:ApiKey"] ?? "";
        var model = string.IsNullOrWhiteSpace(config["OpenAI:ImageModel"]) ? "gpt-image-1" : config["OpenAI:ImageModel"]!;
        if (!string.IsNullOrWhiteSpace(apiKey))
            _client = new ImageClient(model, apiKey);
    }

    public bool IsEnabled => _client is not null;

    public async Task<byte[]?> EnhanceAsync(byte[] imageBytes, CancellationToken ct = default)
    {
        if (_client is null) return null;
        try
        {
            using var input = new MemoryStream(imageBytes);
            var options = new ImageEditOptions { Size = GeneratedImageSize.W1024xH1024 };
            var result = await _client.GenerateImageEditAsync(input, "product.png", Prompt, options, ct);
            return result.Value.ImageBytes?.ToArray();
        }
        catch (Exception ex)
        {
            _log.LogWarning(ex, "Product image enhance failed");
            return null;
        }
    }
}
