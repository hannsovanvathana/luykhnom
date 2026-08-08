using System.Text;
using System.Text.Json;

namespace LuyKnhom.Api.Services;

/// <summary>
/// Turns a raw product snapshot into a clean white-background product photo.
///
/// Primary: Gemini image editing (gemini-2.5-flash-image, "Nano Banana") — an
/// instructed edit that keeps the product and its label text intact far better
/// than gpt-image-1 did (which redrew Khmer as Thai-looking glyphs), while adding
/// a professional studio look. Fallback: the local Python AI service's /remove-bg
/// (rembg u2net) — pixel-perfect background removal, works fully offline.
/// </summary>
public interface IProductImageEnhancer
{
    bool IsEnabled { get; }
    Task<byte[]?> EnhanceAsync(byte[] imageBytes, CancellationToken ct = default);
}

public class ProductImageEnhancer : IProductImageEnhancer
{
    private const string Prompt =
        "Transform this into a professional e-commerce studio product photograph, like a hero shot " +
        "for a premium online store:\n" +
        "- Background: seamless pure white studio sweep (infinity cove), completely clean — no clutter, " +
        "no hands, no table edges.\n" +
        "- Lighting: professional softbox setup — bright, even, diffused light with gentle highlights " +
        "that give the product dimension; no harsh glare or blown-out spots.\n" +
        "- Grounding: a soft, realistic contact shadow and a very subtle floor reflection beneath the " +
        "product so it sits naturally, not floating.\n" +
        "- Composition: product perfectly centered and upright, filling most of the frame, shot " +
        "straight-on at eye level, tack-sharp focus.\n" +
        "- Finish: clean colour correction with accurate, vivid (not oversaturated) colours.\n" +
        "STRICT RULE — the product itself must remain COMPLETELY UNCHANGED: identical shape, colours, " +
        "materials and proportions, and especially the label — every character of the label text " +
        "(Khmer ភាសាខ្មែរ and/or English) must stay exactly as in the original photo. Never redraw, " +
        "translate, or alter any text or logo.";

    private const string GeminiBaseUrl = "https://generativelanguage.googleapis.com/v1beta/models";

    private readonly IHttpClientFactory _httpClientFactory;
    private readonly string _geminiKey;
    private readonly string _geminiModel;
    private readonly string? _aiServiceUrl;
    private readonly string? _aiServiceApiKey;
    private readonly ILogger<ProductImageEnhancer> _log;

    public ProductImageEnhancer(IConfiguration config, IHttpClientFactory httpClientFactory, ILogger<ProductImageEnhancer> log)
    {
        _httpClientFactory = httpClientFactory;
        _log = log;
        _geminiKey = config["AI:Gemini:ApiKey"] ?? "";
        _geminiModel = string.IsNullOrWhiteSpace(config["AI:Gemini:ImageModel"])
            ? "gemini-2.5-flash-image" : config["AI:Gemini:ImageModel"]!;
        _aiServiceUrl = config["AiServiceUrl"];
        _aiServiceApiKey = config["AiServiceApiKey"];
    }

    public bool IsEnabled => !string.IsNullOrWhiteSpace(_geminiKey) || !string.IsNullOrWhiteSpace(_aiServiceUrl);

    public async Task<byte[]?> EnhanceAsync(byte[] imageBytes, CancellationToken ct = default)
    {
        if (!string.IsNullOrWhiteSpace(_geminiKey))
        {
            var viaGemini = await EnhanceWithGeminiAsync(imageBytes, ct);
            if (viaGemini is not null) return viaGemini;
        }
        // Gemini unavailable/failed → pixel-perfect local background removal.
        return await RemoveBgWithLocalServiceAsync(imageBytes, ct);
    }

    private async Task<byte[]?> EnhanceWithGeminiAsync(byte[] imageBytes, CancellationToken ct)
    {
        try
        {
            var body = new
            {
                contents = new[]
                {
                    new
                    {
                        role = "user",
                        parts = new object[]
                        {
                            new { text = Prompt },
                            new { inline_data = new { mime_type = "image/jpeg", data = Convert.ToBase64String(imageBytes) } },
                        },
                    },
                },
                generationConfig = new { responseModalities = new[] { "TEXT", "IMAGE" } },
            };

            using var client = _httpClientFactory.CreateClient();
            client.Timeout = TimeSpan.FromMinutes(2);
            using var content = new StringContent(JsonSerializer.Serialize(body), Encoding.UTF8, "application/json");
            var url = $"{GeminiBaseUrl}/{_geminiModel}:generateContent?key={_geminiKey}";

            using var resp = await client.PostAsync(url, content, ct);
            var respText = await resp.Content.ReadAsStringAsync(ct);
            if (!resp.IsSuccessStatusCode)
            {
                _log.LogWarning("Gemini image edit error {Status}: {Body}",
                    resp.StatusCode, respText.Length > 400 ? respText[..400] : respText);
                return null;
            }

            // The edited image comes back as candidates[0].content.parts[*].inlineData.data.
            using var doc = JsonDocument.Parse(respText);
            if (!doc.RootElement.TryGetProperty("candidates", out var candidates) || candidates.GetArrayLength() == 0)
                return null;
            if (!candidates[0].TryGetProperty("content", out var contentEl) ||
                !contentEl.TryGetProperty("parts", out var parts) || parts.ValueKind != JsonValueKind.Array)
                return null;

            foreach (var part in parts.EnumerateArray())
            {
                if (part.TryGetProperty("inlineData", out var inline) &&
                    inline.TryGetProperty("data", out var dataEl) &&
                    dataEl.ValueKind == JsonValueKind.String)
                {
                    return Convert.FromBase64String(dataEl.GetString()!);
                }
            }
            return null;
        }
        catch (Exception ex)
        {
            _log.LogWarning(ex, "Gemini image enhance failed");
            return null;
        }
    }

    private async Task<byte[]?> RemoveBgWithLocalServiceAsync(byte[] imageBytes, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(_aiServiceUrl)) return null;
        try
        {
            using var client = _httpClientFactory.CreateClient();
            if (!string.IsNullOrWhiteSpace(_aiServiceApiKey) &&
                !_aiServiceApiKey.StartsWith("YOUR_", StringComparison.Ordinal))
                client.DefaultRequestHeaders.Add("X-API-Key", _aiServiceApiKey);
            // First call after an AI-service restart downloads the u2net model (~170MB).
            client.Timeout = TimeSpan.FromMinutes(3);
            using var content = new MultipartFormDataContent();
            using var fileContent = new ByteArrayContent(imageBytes);
            fileContent.Headers.ContentType = new System.Net.Http.Headers.MediaTypeHeaderValue("image/jpeg");
            content.Add(fileContent, "image", "product.jpg");

            var res = await client.PostAsync($"{_aiServiceUrl!.TrimEnd('/')}/remove-bg", content, ct);
            res.EnsureSuccessStatusCode();
            return await res.Content.ReadAsByteArrayAsync(ct);
        }
        catch (Exception ex)
        {
            _log.LogWarning(ex, "Product image enhance (/remove-bg fallback) failed — is the AI service running?");
            return null;
        }
    }
}
