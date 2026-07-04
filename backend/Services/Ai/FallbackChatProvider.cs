namespace LuyKnhom.Api.Services.Ai;

/// <summary>
/// Tries an ordered list of chat providers until one returns a usable result, so the bot
/// keeps working when the primary LLM is down or rate-limited (OpenAI ⇄ Gemini). Providers
/// with no API key are skipped. Each attempt is bounded by a per-attempt timeout so a hung
/// provider can't stall the reply — on timeout we move to the next provider, then give up.
/// Order is set at registration from config <c>AI:Provider</c> (primary first).
/// </summary>
public class FallbackChatProvider : IChatProvider
{
    private readonly IReadOnlyList<IChatProvider> _providers;
    private readonly TimeSpan _perAttemptTimeout;
    private readonly ILogger<FallbackChatProvider> _log;

    public FallbackChatProvider(IReadOnlyList<IChatProvider> providers, IConfiguration config, ILogger<FallbackChatProvider> log)
    {
        _providers = providers;
        _log = log;
        var seconds = config.GetValue<int?>("AI:TimeoutSeconds") ?? 20;
        _perAttemptTimeout = TimeSpan.FromSeconds(Math.Clamp(seconds, 3, 120));
    }

    public bool IsEnabled => _providers.Any(p => p.IsEnabled);
    public string Name => "Fallback(" + string.Join(",", _providers.Select(p => p.Name)) + ")";

    public Task<string?> CompleteTextAsync(string system, string user, float? temperature, int? maxOutputTokens, bool fast, CancellationToken ct) =>
        TryEachAsync((p, token) => p.CompleteTextAsync(system, user, temperature, maxOutputTokens, fast, token), ct);

    public Task<string?> CompleteVisionAsync(string system, string promptText, byte[] imageBytes, string mimeType, float? temperature, int? maxOutputTokens, CancellationToken ct) =>
        TryEachAsync((p, token) => p.CompleteVisionAsync(system, promptText, imageBytes, mimeType, temperature, maxOutputTokens, token), ct);

    public Task<string?> CompleteVisionMultiAsync(string system, string promptText, IReadOnlyList<VisionImage> images, float? temperature, int? maxOutputTokens, CancellationToken ct) =>
        TryEachAsync((p, token) => p.CompleteVisionMultiAsync(system, promptText, images, temperature, maxOutputTokens, token), ct);

    private async Task<string?> TryEachAsync(Func<IChatProvider, CancellationToken, Task<string?>> call, CancellationToken ct)
    {
        foreach (var p in _providers)
        {
            if (!p.IsEnabled) continue;

            // Bound this attempt so a slow/hung provider doesn't block the reply.
            using var cts = CancellationTokenSource.CreateLinkedTokenSource(ct);
            cts.CancelAfter(_perAttemptTimeout);
            try
            {
                var result = await call(p, cts.Token);
                // A non-empty result (including the "{}" unsupported-language sentinel) is a
                // real answer — return it. Only null/blank means "try the next provider".
                if (!string.IsNullOrWhiteSpace(result)) return result;
                _log.LogWarning("Chat provider {Provider} returned no result; trying next.", p.Name);
            }
            catch (OperationCanceledException) when (!ct.IsCancellationRequested)
            {
                _log.LogWarning("Chat provider {Provider} timed out after {Timeout}s; trying next.", p.Name, _perAttemptTimeout.TotalSeconds);
            }
            catch (Exception ex)
            {
                _log.LogWarning(ex, "Chat provider {Provider} threw; trying next.", p.Name);
            }
        }
        return null;
    }
}
