using LuyKnhom.Api.Entities;
using LuyKnhom.Api.Services.Bot;
using OpenAI.Audio;
using OpenAI.Chat;
using System.Text.Json;

namespace LuyKnhom.Api.Services;

public interface IAiService
{
    /// <summary>True when an API key is configured; lets callers skip AI work entirely.</summary>
    bool IsEnabled { get; }
    Task<QuickAdd?> TranscribeAndParseAsync(byte[] audioData, string fileName, CancellationToken ct);
    Task<QuickAdd?> ParseTextAsync(string text, CancellationToken ct);
    Task<QuickAdd?> ParseReceiptAsync(string base64Image, CancellationToken ct);
    Task<string?> GenerateInsightAsync(string jsonStats, bool isRoast, CancellationToken ct);
    Task<string?> AnswerQuestionAsync(string question, string jsonStats, CancellationToken ct);
    Task<string?> AnalyzeDebtExcuseAsync(string excuse, CancellationToken ct);
}

public class OpenAiService : IAiService
{
    private readonly string _apiKey;
    private readonly string _model;
    private readonly ILogger<OpenAiService> _log;

    public OpenAiService(IConfiguration config, ILogger<OpenAiService> log)
    {
        _apiKey = config["OpenAI:ApiKey"] ?? "";
        // Model is configurable so we can move to gpt-4o-mini (cheaper) without code changes.
        _model = string.IsNullOrWhiteSpace(config["OpenAI:Model"]) ? "gpt-4o" : config["OpenAI:Model"]!;
        _log = log;
    }

    public bool IsEnabled => !string.IsNullOrWhiteSpace(_apiKey);

    // Hard rule shared by every prompt: this app supports ONLY Khmer and English.
    private const string LanguageRule =
        "CRITICAL: This finance app supports ONLY Khmer (ភាសាខ្មែរ) and English. " +
        "If the user's content is in any other language, return exactly {} (empty JSON). " +
        "Never translate into a third language; keep Khmer as Khmer and English as English.";

    // Quality bar for any Khmer prose the model produces (insights, answers, roasts).
    private const string KhmerStyle =
        "When you write Khmer, write natural, polite, modern Khmer the way an educated native speaker writes: " +
        "correct spelling and proper word-spacing, NO romanized/transliterated Khmer, never mix in Thai or Lao " +
        "characters, use a warm polite tone (សូម / បាន / ណាស់ / ស្រួល), and format money clearly " +
        "(riel as «1,000៛», dollars as «$1.00»). Avoid stiff machine-translated phrasing.";

    // JSON shape + amount/currency rules reused by the text and voice parsers.
    private const string QuickAddSchema =
        "Parse the message into JSON:\n" +
        "{\n" +
        "  \"keyword\": \"concise item/merchant in Khmer or English, filler words removed\",\n" +
        "  \"amountMinor\": number (KHR = the whole number as-is; USD = multiply by 100 to get cents, e.g. $3.50 -> 350),\n" +
        "  \"currency\": \"KHR\" or \"USD\",\n" +
        "  \"type\": \"Expense\" or \"Income\",\n" +
        "  \"sharedWith\": [\"person names if the user splits a bill / lends, else empty\"]\n" +
        "}\n" +
        "Examples:\n" +
        "1. 'ទិញកាហ្វេ ៥០០០ រៀល' -> {\"keyword\":\"កាហ្វេ\",\"amountMinor\":5000,\"currency\":\"KHR\",\"type\":\"Expense\",\"sharedWith\":[]}\n" +
        "2. 'Got my salary 500 dollars' -> {\"keyword\":\"Salary\",\"amountMinor\":50000,\"currency\":\"USD\",\"type\":\"Income\",\"sharedWith\":[]}\n" +
        "3. 'ញ៉ាំអីជុំគ្នា ២ម៉ឺន ជាមួយ វឌ្ឍនា' -> {\"keyword\":\"ញ៉ាំអី\",\"amountMinor\":20000,\"currency\":\"KHR\",\"type\":\"Expense\",\"sharedWith\":[\"វឌ្ឍនា\"]}\n" +
        "Return ONLY the raw JSON. No markdown, no explanation.";

    public async Task<QuickAdd?> TranscribeAndParseAsync(byte[] audioData, string fileName, CancellationToken ct)
    {
        if (!IsEnabled) return null;
        try
        {
            var audioClient = new AudioClient("whisper-1", _apiKey);

            using var audioStream = new MemoryStream(audioData);
            var transcriptionOptions = new AudioTranscriptionOptions { ResponseFormat = AudioTranscriptionFormat.Text };
            var transcriptionResult = await audioClient.TranscribeAudioAsync(audioStream, fileName, transcriptionOptions, ct);
            var transcript = transcriptionResult.Value.Text;
            if (string.IsNullOrWhiteSpace(transcript)) return null;

            return await ParseTextAsync(transcript, ct);
        }
        catch (Exception ex)
        {
            _log.LogWarning(ex, "Voice transcription/parse failed");
            return null;
        }
    }

    public async Task<QuickAdd?> ParseTextAsync(string text, CancellationToken ct)
    {
        if (!IsEnabled || string.IsNullOrWhiteSpace(text)) return null;

        var prompt =
            "You are an advanced AI transaction parser for a Cambodian finance app. " +
            LanguageRule + "\n" + QuickAddSchema;

        var messages = new List<ChatMessage>
        {
            new SystemChatMessage(prompt),
            new UserChatMessage(text)
        };

        try
        {
            var chatClient = new ChatClient(_model, _apiKey);
            var chatResult = await chatClient.CompleteChatAsync(messages, cancellationToken: ct);
            return ToQuickAdd(chatResult.Value.Content[0].Text);
        }
        catch (Exception ex)
        {
            _log.LogWarning(ex, "AI text parse failed");
            return null;
        }
    }

    public async Task<QuickAdd?> ParseReceiptAsync(string base64Image, CancellationToken ct)
    {
        if (!IsEnabled || string.IsNullOrWhiteSpace(base64Image)) return null;

        var prompt =
            "You are an advanced AI Cambodian finance receipt parser. " + LanguageRule + "\n" +
            "Read the receipt image. Extract the Merchant Name, the Total Amount (KHR or USD), and categorize it. " +
            "Return JSON:\n" +
            "{\n" +
            "  \"keyword\": \"exact merchant name or main items, in Khmer or English\",\n" +
            "  \"amountMinor\": number (KHR = whole number; USD = total*100, e.g. $10.50 -> 1050),\n" +
            "  \"currency\": \"KHR\" or \"USD\",\n" +
            "  \"type\": \"Expense\"\n" +
            "}\n" +
            "Return ONLY the raw JSON. No markdown.";

        try
        {
            var chatClient = new ChatClient(_model, _apiKey);
            var messages = new List<ChatMessage>
            {
                new SystemChatMessage(prompt),
                new UserChatMessage(ChatMessageContentPart.CreateImagePart(
                    BinaryData.FromBytes(Convert.FromBase64String(base64Image)), "image/jpeg"))
            };

            var chatResult = await chatClient.CompleteChatAsync(messages, cancellationToken: ct);
            return ToQuickAdd(chatResult.Value.Content[0].Text);
        }
        catch (Exception ex)
        {
            _log.LogWarning(ex, "AI receipt parse failed");
            return null;
        }
    }

    public async Task<string?> GenerateInsightAsync(string jsonStats, bool isRoast, CancellationToken ct)
    {
        if (!IsEnabled) return null;

        var persona = isRoast
            ? "You are a brutally honest, savage, and funny financial AI roast master. You roast the user for their bad spending habits. Use emojis. Keep it under 4 sentences. Make it punchy and playful."
            : "You are a highly supportive and wise financial AI coach. You encourage the user to save money and give polite, constructive feedback based on their spending. Use emojis. Keep it under 4 sentences.";

        var prompt =
            $"{persona}\n{LanguageRule}\n{KhmerStyle}\n" +
            "Write your reply in natural, beautiful Khmer (the app's default language).\n\n" +
            $"User's weekly spending stats (JSON):\n{jsonStats}\n\nGenerate the response text directly (no markdown):";

        try
        {
            var chatClient = new ChatClient(_model, _apiKey);
            var chatResult = await chatClient.CompleteChatAsync(
                new List<ChatMessage> { new SystemChatMessage(prompt) }, cancellationToken: ct);
            return chatResult.Value.Content[0].Text.Trim();
        }
        catch (Exception ex)
        {
            _log.LogWarning(ex, "AI insight generation failed");
            return null;
        }
    }

    public async Task<string?> AnswerQuestionAsync(string question, string jsonStats, CancellationToken ct)
    {
        if (!IsEnabled || string.IsNullOrWhiteSpace(question)) return null;

        var prompt =
            "You are a helpful, friendly personal-finance assistant for a Cambodian app. " + LanguageRule + "\n" +
            "Answer the user's question using ONLY the JSON data provided below — do not invent numbers. " +
            "If the data can't answer it, say so politely. Reply in the SAME language the user asked in " +
            "(Khmer question → Khmer answer; English → English). Keep it concise and friendly. " +
            "If you reply in Khmer: " + KhmerStyle + " " +
            "Amounts are in minor units: KHR = riel as-is, USD = cents (divide by 100). Format money nicely.\n\n" +
            $"User's finance data (JSON):\n{jsonStats}";

        try
        {
            var chatClient = new ChatClient(_model, _apiKey);
            var chatResult = await chatClient.CompleteChatAsync(new List<ChatMessage>
            {
                new SystemChatMessage(prompt),
                new UserChatMessage(question)
            }, cancellationToken: ct);
            return chatResult.Value.Content[0].Text.Trim();
        }
        catch (Exception ex)
        {
            _log.LogWarning(ex, "AI question answering failed");
            return null;
        }
    }

    public async Task<string?> AnalyzeDebtExcuseAsync(string excuse, CancellationToken ct)
    {
        if (!IsEnabled || string.IsNullOrWhiteSpace(excuse)) return null;

        var prompt =
            "You are a witty, smart, and somewhat sarcastic AI Debt Analyzer. " + LanguageRule + "\n" +
            "A debtor gave this excuse for not repaying money they owe: " +
            $"\"{excuse}\"\n\n" +
            "Analyze it. If it sounds fake or lame, roast it playfully. If it sounds genuine, be mildly empathetic but firm that they still must pay. " +
            "Write your reply in Khmer, under 3 sentences. " + KhmerStyle;

        try
        {
            var chatClient = new ChatClient(_model, _apiKey);
            var chatResult = await chatClient.CompleteChatAsync(
                new List<ChatMessage> { new SystemChatMessage(prompt) }, cancellationToken: ct);
            return chatResult.Value.Content[0].Text.Trim();
        }
        catch (Exception ex)
        {
            _log.LogWarning(ex, "AI debt-excuse analysis failed");
            return null;
        }
    }

    /// <summary>Deserialize a model reply into a validated QuickAdd, or null if unusable.</summary>
    private QuickAdd? ToQuickAdd(string? raw)
    {
        var json = ExtractJson(raw);
        if (json is null) return null;

        try
        {
            var parsed = JsonSerializer.Deserialize<AiQuickAddResult>(
                json, new JsonSerializerOptions { PropertyNameCaseInsensitive = true });
            if (parsed is null || parsed.AmountMinor <= 0) return null;

            var currency = parsed.Currency?.Trim().ToUpperInvariant() == "USD" ? "USD" : "KHR";
            var type = string.Equals(parsed.Type?.Trim(), "Income", StringComparison.OrdinalIgnoreCase)
                ? TransactionType.Income : TransactionType.Expense;
            var shared = parsed.SharedWith?.Where(s => !string.IsNullOrWhiteSpace(s)).ToList();

            return new QuickAdd(parsed.Keyword?.Trim() ?? "", parsed.AmountMinor, currency, type,
                shared is { Count: > 0 } ? shared : null);
        }
        catch (Exception ex)
        {
            _log.LogWarning(ex, "Failed to deserialize AI JSON: {Raw}", raw);
            return null;
        }
    }

    /// <summary>
    /// Pulls the first JSON object out of a model reply, tolerating ```json fences,
    /// stray prose, or an empty {} "unsupported language" sentinel (returns null).
    /// </summary>
    private static string? ExtractJson(string? raw)
    {
        if (string.IsNullOrWhiteSpace(raw)) return null;
        var start = raw.IndexOf('{');
        var end = raw.LastIndexOf('}');
        if (start < 0 || end <= start) return null;
        var json = raw.Substring(start, end - start + 1).Trim();
        return json == "{}" ? null : json;
    }
}

public class AiQuickAddResult
{
    public string Keyword { get; set; } = "";
    public long AmountMinor { get; set; }
    public string Currency { get; set; } = "KHR";
    public string Type { get; set; } = "Expense";
    public List<string> SharedWith { get; set; } = new();
}
