using System.Text;
using System.Text.Json;

namespace LuyKnhom.Api.Services.Ai;

/// <summary>
/// <see cref="IChatProvider"/> over Google's Gemini REST API (generativelanguage.googleapis.com).
/// Strong at Khmer and cheaper than frontier models. Model is config-driven
/// (<c>AI:Gemini:Model</c>, default gemini-2.5-flash) so it can be bumped without code changes.
/// </summary>
public class GeminiChatProvider : IChatProvider
{
    private readonly string _apiKey;
    private readonly string _model;       // prose/vision: insights, answers, receipts
    private readonly string _parseModel;  // quick-add parsing (fast path)
    private readonly HttpClient _http;
    private readonly ILogger<GeminiChatProvider> _log;

    private const string BaseUrl = "https://generativelanguage.googleapis.com/v1beta/models";

    public GeminiChatProvider(IConfiguration config, HttpClient http, ILogger<GeminiChatProvider> log)
    {
        _apiKey = config["AI:Gemini:ApiKey"] ?? "";
        // Prose model — bump to gemini-2.5-pro for the best Khmer grammar (slower/costlier).
        _model = string.IsNullOrWhiteSpace(config["AI:Gemini:Model"]) ? "gemini-2.5-flash" : config["AI:Gemini:Model"]!;
        // Fast model for quick-add parsing; defaults to flash so parsing stays snappy even if
        // the prose model is set to pro.
        _parseModel = string.IsNullOrWhiteSpace(config["AI:Gemini:ParseModel"]) ? "gemini-2.5-flash" : config["AI:Gemini:ParseModel"]!;
        _http = http;
        _log = log;
    }

    public bool IsEnabled => !string.IsNullOrWhiteSpace(_apiKey);
    public string Name => "Gemini";

    public Task<string?> CompleteTextAsync(string system, string user, float? temperature, int? maxOutputTokens, bool fast, CancellationToken ct)
    {
        var parts = new List<object>();
        if (!string.IsNullOrEmpty(user)) parts.Add(new { text = user });
        else parts.Add(new { text = " " }); // Gemini requires at least one user part
        return GenerateAsync(fast ? _parseModel : _model, system, parts, temperature, maxOutputTokens, ct);
    }

    public Task<string?> CompleteVisionAsync(string system, string promptText, byte[] imageBytes, string mimeType, float? temperature, int? maxOutputTokens, CancellationToken ct)
    {
        var parts = new List<object>
        {
            new { text = promptText },
            new { inline_data = new { mime_type = mimeType, data = Convert.ToBase64String(imageBytes) } }
        };
        return GenerateAsync(_model, system, parts, temperature, maxOutputTokens, ct);
    }

    public Task<string?> CompleteVisionMultiAsync(string system, string promptText, IReadOnlyList<VisionImage> images, float? temperature, int? maxOutputTokens, CancellationToken ct)
    {
        var parts = new List<object> { new { text = promptText } };
        foreach (var img in images)
            parts.Add(new { inline_data = new { mime_type = img.MimeType, data = Convert.ToBase64String(img.Bytes) } });
        return GenerateAsync(_model, system, parts, temperature, maxOutputTokens, ct);
    }

    private async Task<string?> GenerateAsync(string model, string system, List<object> userParts, float? temperature, int? maxOutputTokens, CancellationToken ct)
    {
        if (!IsEnabled) return null;
        try
        {
            var body = new Dictionary<string, object>
            {
                ["contents"] = new[] { new { role = "user", parts = userParts } }
            };
            if (!string.IsNullOrWhiteSpace(system))
                body["system_instruction"] = new { parts = new[] { new { text = system } } };

            var genConfig = new Dictionary<string, object>
            {
                // Gemini 2.5 models "think" by default, and those hidden thinking tokens are
                // charged against maxOutputTokens — which silently TRUNCATES short structured
                // replies (e.g. {"index": 2} came back as just {"index": ). We do structured
                // extraction, not open-ended reasoning, so disable thinking: it stops the
                // truncation AND makes every call noticeably faster.
                ["thinkingConfig"] = new { thinkingBudget = 0 }
            };
            if (temperature is { } t) genConfig["temperature"] = t;
            if (maxOutputTokens is { } m) genConfig["maxOutputTokens"] = m;
            body["generationConfig"] = genConfig;

            var json = JsonSerializer.Serialize(body);
            using var content = new StringContent(json, Encoding.UTF8, "application/json");
            var url = $"{BaseUrl}/{model}:generateContent?key={_apiKey}";

            using var resp = await _http.PostAsync(url, content, ct);
            var respText = await resp.Content.ReadAsStringAsync(ct);
            if (!resp.IsSuccessStatusCode)
            {
                _log.LogWarning("Gemini API error {Status}: {Body}", resp.StatusCode, Truncate(respText, 500));
                return null;
            }

            return ExtractText(respText);
        }
        catch (Exception ex)
        {
            _log.LogWarning(ex, "Gemini completion failed");
            return null;
        }
    }

    /// <summary>Pulls the model text out of candidates[0].content.parts[*].text, joined.</summary>
    private string? ExtractText(string responseJson)
    {
        try
        {
            using var doc = JsonDocument.Parse(responseJson);
            if (!doc.RootElement.TryGetProperty("candidates", out var candidates) || candidates.GetArrayLength() == 0)
                return null;
            var first = candidates[0];
            if (!first.TryGetProperty("content", out var contentEl) ||
                !contentEl.TryGetProperty("parts", out var parts) || parts.ValueKind != JsonValueKind.Array)
                return null;

            var sb = new StringBuilder();
            foreach (var part in parts.EnumerateArray())
                if (part.TryGetProperty("text", out var textEl) && textEl.ValueKind == JsonValueKind.String)
                    sb.Append(textEl.GetString());

            var text = sb.ToString();
            return string.IsNullOrWhiteSpace(text) ? null : text;
        }
        catch (Exception ex)
        {
            _log.LogWarning(ex, "Failed to parse Gemini response");
            return null;
        }
    }

    private static string Truncate(string s, int max) => s.Length <= max ? s : s[..max];
}
