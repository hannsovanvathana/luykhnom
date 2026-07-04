namespace LuyKnhom.Api.Services.Ai;

/// <summary>One image for a vision request: raw bytes + mime type.</summary>
public readonly record struct VisionImage(byte[] Bytes, string MimeType);

/// <summary>
/// Transport-only abstraction over a chat LLM. All prompt text and Khmer rules live in
/// <see cref="OpenAiService"/>; this interface just swaps the provider (OpenAI / Gemini)
/// behind the scenes. Implementations return the raw model text or null on failure.
/// </summary>
public interface IChatProvider
{
    /// <summary>True when this provider has an API key configured.</summary>
    bool IsEnabled { get; }

    /// <summary>A short name for logging ("OpenAI" / "Gemini").</summary>
    string Name { get; }

    /// <summary>
    /// Text-only completion. Returns the model's raw text, or null on failure.
    /// <paramref name="fast"/> requests the cheaper/faster model tier (e.g. gpt-4o-mini)
    /// for simple structured-extraction tasks like quick-add parsing.
    /// </summary>
    Task<string?> CompleteTextAsync(string system, string user, float? temperature, int? maxOutputTokens, bool fast, CancellationToken ct);

    /// <summary>Vision completion: a text prompt plus one image. Returns raw text, or null on failure.</summary>
    Task<string?> CompleteVisionAsync(string system, string promptText, byte[] imageBytes, string mimeType, float? temperature, int? maxOutputTokens, CancellationToken ct);

    /// <summary>Vision completion over several images in order (the prompt refers to them by
    /// position). Used to match a query photo against saved product reference photos.</summary>
    Task<string?> CompleteVisionMultiAsync(string system, string promptText, IReadOnlyList<VisionImage> images, float? temperature, int? maxOutputTokens, CancellationToken ct);
}
