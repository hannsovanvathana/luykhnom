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
    private readonly GeneratedImageQuality _quality;

    public ProductImageEnhancer(IConfiguration config, ILogger<ProductImageEnhancer> log)
    {
        _log = log;
        var apiKey = config["OpenAI:ApiKey"] ?? "";
        var model = string.IsNullOrWhiteSpace(config["OpenAI:ImageModel"]) ? "gpt-image-1" : config["OpenAI:ImageModel"]!;
        // gpt-image-1 render quality drives latency: "low" is ~4-8x faster than the
        // default (auto → high). Low is plenty for a small product thumbnail; bump via
        // OpenAI:ImageQuality (low|medium|high) if label text needs more detail.
        var quality = string.IsNullOrWhiteSpace(config["OpenAI:ImageQuality"]) ? "low" : config["OpenAI:ImageQuality"]!;
        _quality = new GeneratedImageQuality(quality);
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
#pragma warning disable OPENAI001 // ImageEditOptions.Quality is marked experimental in SDK 2.11
            var options = new ImageEditOptions
            {
                Size = GeneratedImageSize.W1024xH1024,
                Quality = _quality,
            };
#pragma warning restore OPENAI001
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
