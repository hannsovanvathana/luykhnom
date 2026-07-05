namespace LuyKnhom.Api.Services;

/// <summary>
/// Turns a raw product snapshot into a clean white-background product photo by
/// calling the local Python AI service's /remove-bg (rembg / u2net segmentation).
///
/// WHY not OpenAI image edit: gpt-image-1 REGENERATES the whole image, which kept
/// altering the product — most visibly redrawing Khmer label text as Thai-looking
/// glyphs. rembg only cuts the product out of the background: the product pixels
/// (and every character on the label) stay bit-for-bit original.
/// </summary>
public interface IProductImageEnhancer
{
    bool IsEnabled { get; }
    Task<byte[]?> EnhanceAsync(byte[] imageBytes, CancellationToken ct = default);
}

public class ProductImageEnhancer : IProductImageEnhancer
{
    private readonly IHttpClientFactory _httpClientFactory;
    private readonly string? _baseUrl;
    private readonly ILogger<ProductImageEnhancer> _log;

    public ProductImageEnhancer(IConfiguration config, IHttpClientFactory httpClientFactory, ILogger<ProductImageEnhancer> log)
    {
        _httpClientFactory = httpClientFactory;
        _log = log;
        _baseUrl = config["AiServiceUrl"];   // same service that does /stt and /tts
    }

    public bool IsEnabled => !string.IsNullOrWhiteSpace(_baseUrl);

    public async Task<byte[]?> EnhanceAsync(byte[] imageBytes, CancellationToken ct = default)
    {
        if (!IsEnabled) return null;
        try
        {
            using var client = _httpClientFactory.CreateClient();
            // First call after an AI-service restart downloads the u2net model (~170MB).
            client.Timeout = TimeSpan.FromMinutes(3);
            using var content = new MultipartFormDataContent();
            using var fileContent = new ByteArrayContent(imageBytes);
            fileContent.Headers.ContentType = new System.Net.Http.Headers.MediaTypeHeaderValue("image/jpeg");
            content.Add(fileContent, "image", "product.jpg");

            var res = await client.PostAsync($"{_baseUrl!.TrimEnd('/')}/remove-bg", content, ct);
            res.EnsureSuccessStatusCode();
            return await res.Content.ReadAsByteArrayAsync(ct);
        }
        catch (Exception ex)
        {
            _log.LogWarning(ex, "Product image enhance (/remove-bg) failed — is the AI service running?");
            return null;
        }
    }
}
