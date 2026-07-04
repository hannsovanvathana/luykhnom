using OpenAI.Chat;

namespace LuyKnhom.Api.Services.Ai;

/// <summary>
/// <see cref="IChatProvider"/> over the OpenAI .NET SDK. Reuses the SDK clients (built once,
/// thread-safe, connection-pooling) to avoid per-call TLS/pipeline setup latency.
/// Keeps the two-tier model setup: a primary model for vision/insights and a faster/cheaper
/// model for quick-add parsing.
/// </summary>
public class OpenAiChatProvider : IChatProvider
{
    private readonly ILogger<OpenAiChatProvider> _log;
    private readonly ChatClient? _chatClient;       // primary model: vision, insights, answers
    private readonly ChatClient? _parseChatClient;  // lighter/faster model: quick-add parsing

    public OpenAiChatProvider(IConfiguration config, ILogger<OpenAiChatProvider> log)
    {
        _log = log;
        var apiKey = config["OpenAI:ApiKey"] ?? "";
        // Model is configurable so we can move to gpt-4o-mini (cheaper) without code changes.
        var model = string.IsNullOrWhiteSpace(config["OpenAI:Model"]) ? "gpt-4o" : config["OpenAI:Model"]!;
        // Quick-add parsing is a simple structured-extraction task, so it defaults to the
        // much faster/cheaper gpt-4o-mini. Set OpenAI:ParseModel to "gpt-4o" if accuracy drops.
        var parseModel = string.IsNullOrWhiteSpace(config["OpenAI:ParseModel"]) ? "gpt-4o-mini" : config["OpenAI:ParseModel"]!;

        if (!string.IsNullOrWhiteSpace(apiKey))
        {
            _chatClient = new ChatClient(model, apiKey);
            _parseChatClient = new ChatClient(parseModel, apiKey);
        }
    }

    public bool IsEnabled => _chatClient is not null;
    public string Name => "OpenAI";

    public async Task<string?> CompleteTextAsync(string system, string user, float? temperature, int? maxOutputTokens, bool fast, CancellationToken ct)
    {
        var client = fast ? _parseChatClient : _chatClient;
        if (client is null) return null;
        try
        {
            var messages = new List<ChatMessage> { new SystemChatMessage(system) };
            if (!string.IsNullOrEmpty(user)) messages.Add(new UserChatMessage(user));
            var result = await client.CompleteChatAsync(messages, BuildOptions(temperature, maxOutputTokens), ct);
            return result.Value.Content[0].Text;
        }
        catch (Exception ex)
        {
            _log.LogWarning(ex, "OpenAI text completion failed");
            return null;
        }
    }

    public async Task<string?> CompleteVisionAsync(string system, string promptText, byte[] imageBytes, string mimeType, float? temperature, int? maxOutputTokens, CancellationToken ct)
    {
        if (_chatClient is null) return null;
        try
        {
            var messages = new List<ChatMessage>
            {
                new UserChatMessage(
                    ChatMessageContentPart.CreateTextPart(string.IsNullOrEmpty(system) ? promptText : system + "\n" + promptText),
                    ChatMessageContentPart.CreateImagePart(BinaryData.FromBytes(imageBytes), mimeType))
            };
            var result = await _chatClient.CompleteChatAsync(messages, BuildOptions(temperature, maxOutputTokens), ct);
            return result.Value.Content[0].Text;
        }
        catch (Exception ex)
        {
            _log.LogWarning(ex, "OpenAI vision completion failed");
            return null;
        }
    }

    public async Task<string?> CompleteVisionMultiAsync(string system, string promptText, IReadOnlyList<VisionImage> images, float? temperature, int? maxOutputTokens, CancellationToken ct)
    {
        if (_chatClient is null) return null;
        if (images.Count == 0) return await CompleteTextAsync(system, promptText, temperature, maxOutputTokens, false, ct);
        try
        {
            var parts = new List<ChatMessageContentPart>
            {
                ChatMessageContentPart.CreateTextPart(string.IsNullOrEmpty(system) ? promptText : system + "\n" + promptText)
            };
            foreach (var img in images)
                parts.Add(ChatMessageContentPart.CreateImagePart(BinaryData.FromBytes(img.Bytes), img.MimeType));

            var result = await _chatClient.CompleteChatAsync(
                new List<ChatMessage> { new UserChatMessage(parts) }, BuildOptions(temperature, maxOutputTokens), ct);
            return result.Value.Content[0].Text;
        }
        catch (Exception ex)
        {
            _log.LogWarning(ex, "OpenAI multi-image vision completion failed");
            return null;
        }
    }

    private static ChatCompletionOptions? BuildOptions(float? temperature, int? maxOutputTokens)
    {
        if (temperature is null && maxOutputTokens is null) return null;
        var options = new ChatCompletionOptions();
        if (temperature is { } t) options.Temperature = t;
        if (maxOutputTokens is { } m) options.MaxOutputTokenCount = m;
        return options;
    }
}
