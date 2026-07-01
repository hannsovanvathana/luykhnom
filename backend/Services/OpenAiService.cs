using LuyKnhom.Api.Entities;
using LuyKnhom.Api.Services.Ai;
using LuyKnhom.Api.Services.Bot;
using System.Text.Json;

namespace LuyKnhom.Api.Services;

public interface IAiService
{
    /// <summary>True when a text provider (OpenAI or Gemini) is configured; lets callers skip AI work entirely.</summary>
    bool IsEnabled { get; }
    Task<QuickAdd?> ParseTextAsync(string text, string? userContext, CancellationToken ct);
    Task<QuickAdd?> ParseReceiptAsync(string base64Image, CancellationToken ct);
    Task<LuyKnhom.Api.Dtos.ReceiptParsedResultDto?> ParseReceiptItemsAsync(string base64Image, CancellationToken ct);
    /// <summary><paramref name="spellOutNumbers"/> forces Khmer-word numbers; leave false for on-screen text so money shows as «5,000៛».</summary>
    Task<string?> GenerateInsightAsync(string jsonStats, bool isRoast, bool spellOutNumbers, CancellationToken ct);
    Task<string?> AnswerQuestionAsync(string question, string jsonStats, CancellationToken ct);
    Task<string?> AnalyzeDebtExcuseAsync(string excuse, CancellationToken ct);
    Task<string?> GenerateCoachCommentAsync(string txDetails, string coachContext, bool isRoast, CancellationToken ct);
    Task<List<QuickAdd>?> ParseBankStatementAsync(string text, CancellationToken ct);
    Task<string?> SpeechToTextAsync(byte[] oggData, CancellationToken ct);
    Task<byte[]?> TextToSpeechAsync(string text, CancellationToken ct);
}

public class OpenAiService : IAiService
{
    private readonly IChatProvider _chat;
    private readonly ILogger<OpenAiService> _log;
    private readonly IConfiguration _config;
    private readonly IHttpClientFactory _httpClientFactory;

    public OpenAiService(IChatProvider chat, IConfiguration config, ILogger<OpenAiService> log, IHttpClientFactory httpClientFactory)
    {
        _chat = chat;
        _config = config;
        _log = log;
        _httpClientFactory = httpClientFactory;
    }

    /// <summary>Text AI is available whenever the configured chat provider has a key.</summary>
    public bool IsEnabled => _chat.IsEnabled;

    // Hard rule shared by every prompt: this app supports ONLY Khmer and English.
    private const string LanguageRule =
        "CRITICAL: This finance app supports ONLY Khmer (ភាសាខ្មែរ) and English. " +
        "If the user's content is in any other language, return exactly {} (empty JSON). " +
        "Never translate into a third language; keep Khmer as Khmer and English as English.";

    // Quality bar for any Khmer prose the model produces (insights, answers, roasts).
    private const string KhmerStyle =
        "When you write Khmer, write fluent, grammatically CORRECT, natural modern Khmer exactly as an " +
        "educated Cambodian native speaker would write — NOT machine-translated Khmer. Follow these rules:\n" +
        "1. Correct Khmer grammar: natural subject–verb–object order and proper particles " +
        "(នឹង, បាន, ហើយ, នៅ, ទៅ, មក, ដែល, ព្រោះ, ដើម្បី). Make every sentence grammatical.\n" +
        "2. Correct spelling, subscripts (ជើង) and word-spacing: Khmer puts NO space inside a word — " +
        "only between phrases/clauses. Never break a word in the middle, and never split a base " +
        "character from its vowel/subscript signs.\n" +
        "3. NO romanized/transliterated Khmer; never mix in Thai, Lao, or Vietnamese characters or spellings.\n" +
        "4. Use everyday spoken vocabulary a real Cambodian would actually say — not stiff literary/dictionary words. " +
        "Prefer common words (e.g. ប្រាក់/លុយ, ចំណាយ, សន្សំ) over rare or Sanskritized ones.\n" +
        "5. Use the right particle/word: ឱ្យ (to give/let), ត្រូវ (must), គួរ (should), កុំ (do not), " +
        "កំពុង (currently). Don't confuse them.\n" +
        "6. Warm, polite, human tone (សូម, បាន, ណាស់, ស្រួល, ហើយ). Sound like a real person, not a robot.\n" +
        "7. Keep sentences short and clear. End complete Khmer sentences with the Khmer full stop «។», " +
        "and use «ៗ» for repetition where natural.\n" +
        "8. Format money clearly (riel as «1,000៛», dollars as «$1.00»).\n" +
        "9. SELF-CHECK before you reply: silently re-read your Khmer and fix any grammar, spelling, " +
        "spacing, or particle mistakes so the final text reads as flawless native Khmer. Output only the corrected text.";

    // JSON shape + amount/currency rules reused by the text and voice parsers.
    private const string QuickAddSchema =
        "Parse the message into JSON:\n" +
        "{\n" +
        "  \"keyword\": \"concise item/merchant exactly as written in Khmer or English, filler words removed\",\n" +
        "  \"amountMinor\": number (KHR = the whole number as-is; USD = multiply by 100 to get cents, e.g. $3.50 -> 350),\n" +
        "  \"currency\": \"KHR\" or \"USD\",\n" +
        "  \"type\": \"Expense\", \"Income\", or \"Goal\",\n" +
        "  \"sharedWith\": [\"person names if the user splits a bill / lends, else empty\"]\n" +
        "}\n" +
        "KHMER LANGUAGE RULES:\n" +
        "- PRESERVE KHMER NAMES: Never translate Khmer names to English (e.g., 'អរុណកាហ្វេ' must stay 'អរុណកាហ្វេ').\n" +
        "- MONEY SLANG: ម៉ឺន = 10,000, ពាន់ = 1,000, កន្លះ = half. (e.g., ១ម៉ឺនកន្លះ = 15000 KHR, 1.5$ = 150 USD).\n" +
        "- NUMBERS: ១=1, ២=2, ៣=3, ៤=4, ៥=5, ៦=6, ៧=7, ៨=8, ៩=9, ០=0.\n" +
        "- CURRENCY INFERENCE: If it says 'ដុល្លារ' or '$', it's USD. If it says 'រៀល', 'k', 'K', '៛' or just 'ម៉ឺន'/'ពាន់', assume KHR. If it's a huge number like 50000, it's KHR.\n" +
        "- If it says 'បើកប្រាក់ខែ' or 'បានលុយ', it is Income.\n" +
        "Examples:\n" +
        "1. 'ទិញកាហ្វេ ៥០០០ រៀល' -> {\"keyword\":\"កាហ្វេ\",\"amountMinor\":5000,\"currency\":\"KHR\",\"type\":\"Expense\",\"sharedWith\":[]}\n" +
        "2. 'ចាក់សាំង ១ម៉ឺនកន្លះ' -> {\"keyword\":\"ចាក់សាំង\",\"amountMinor\":15000,\"currency\":\"KHR\",\"type\":\"Expense\",\"sharedWith\":[]}\n" +
        "3. 'ញ៉ាំអីជុំគ្នា ២ម៉ឺន ជាមួយ វឌ្ឍនា' -> {\"keyword\":\"ញ៉ាំអី\",\"amountMinor\":20000,\"currency\":\"KHR\",\"type\":\"Expense\",\"sharedWith\":[\"វឌ្ឍនា\"]}\n" +
        "4. 'Pay internet 15$' -> {\"keyword\":\"internet\",\"amountMinor\":1500,\"currency\":\"USD\",\"type\":\"Expense\",\"sharedWith\":[]}\n" +
        "5. 'ចង់សន្សំលុយទិញឡាន ៥០០ដុល្លារ' -> {\"keyword\":\"ទិញឡាន\",\"amountMinor\":50000,\"currency\":\"USD\",\"type\":\"Goal\",\"sharedWith\":[]}\n" +
        "Return ONLY the raw JSON. No markdown, no explanation.";

    public async Task<QuickAdd?> ParseTextAsync(string text, string? userContext, CancellationToken ct)
    {
        if (!IsEnabled || string.IsNullOrWhiteSpace(text)) return null;

        var prompt =
            "You are an advanced AI transaction parser for a Cambodian finance app. " +
            LanguageRule + "\n" + QuickAddSchema;

        if (!string.IsNullOrWhiteSpace(userContext))
        {
            prompt += "\n\nUSER HABITS CONTEXT (Use this to infer missing details):\n" + userContext;
        }

        // Deterministic (temp 0) for reliable JSON, on the faster parse model.
        // Output is one small JSON object — cap tokens so the model can't ramble.
        var raw = await _chat.CompleteTextAsync(prompt, text, temperature: 0f, maxOutputTokens: 200, fast: true, ct);
        return ToQuickAdd(raw);
    }

    public async Task<QuickAdd?> ParseReceiptAsync(string base64Image, CancellationToken ct)
    {
        if (!IsEnabled || string.IsNullOrWhiteSpace(base64Image)) return null;

        var prompt =
            "You are an advanced AI Cambodian finance receipt parser. " + LanguageRule + "\n" +
            "Read the receipt image. Extract the Merchant Name EXACTLY AS WRITTEN in Khmer or English. Do not translate Khmer names (e.g. ហាងកាហ្វេ stays ហាងកាហ្វេ). " +
            "Extract the Total Amount (KHR or USD), and categorize it. Pay close attention to '៛' vs '$' in blurry KHQR receipts.\n" +
            "Return JSON:\n" +
            "{\n" +
            "  \"keyword\": \"exact merchant name or main items, in Khmer or English\",\n" +
            "  \"amountMinor\": number (KHR = whole number; USD = total*100, e.g. $10.50 -> 1050),\n" +
            "  \"currency\": \"KHR\" or \"USD\",\n" +
            "  \"type\": \"Expense\"\n" +
            "}\n" +
            "Return ONLY the raw JSON. No markdown.";

        // Single small JSON object out — low temp + token cap for speed/reliability.
        var raw = await _chat.CompleteVisionAsync(prompt, "", Convert.FromBase64String(base64Image), "image/jpeg",
            temperature: 0.1f, maxOutputTokens: 300, ct);
        return ToQuickAdd(raw);
    }

    public async Task<List<QuickAdd>?> ParseBankStatementAsync(string text, CancellationToken ct)
    {
        if (!IsEnabled || string.IsNullOrWhiteSpace(text)) return null;

        var prompt =
            "You are an advanced AI Bank Statement parser. " + LanguageRule + "\n" +
            "Extract ALL valid transactions from the provided text.\n" +
            "Return JSON:\n" +
            "{\n" +
            "  \"transactions\": [\n" +
            "    {\n" +
            "      \"keyword\": \"merchant or description\",\n" +
            "      \"amountMinor\": number,\n" +
            "      \"currency\": \"KHR\" or \"USD\",\n" +
            "      \"type\": \"Expense\" or \"Income\"\n" +
            "    }\n" +
            "  ]\n" +
            "}\n" +
            "Return ONLY the raw JSON. No markdown.";

        try
        {
            var rawText = await _chat.CompleteTextAsync(prompt, text, temperature: 0.1f, maxOutputTokens: null, fast: false, ct);
            if (rawText is null) return null;
            var json = ExtractJson(rawText.Trim());
            if (json == null) return null;

            var parsedDoc = JsonSerializer.Deserialize<JsonElement>(json);
            if (!parsedDoc.TryGetProperty("transactions", out var txArray) || txArray.ValueKind != JsonValueKind.Array) return null;

            var list = new List<QuickAdd>();
            foreach (var element in txArray.EnumerateArray())
            {
                var parsed = JsonSerializer.Deserialize<AiQuickAddResult>(element.GetRawText(), new JsonSerializerOptions { PropertyNameCaseInsensitive = true });
                if (parsed != null && parsed.AmountMinor > 0)
                {
                    var currency = parsed.Currency?.Trim().ToUpperInvariant() == "USD" ? "USD" : "KHR";
                    var type = string.Equals(parsed.Type?.Trim(), "Income", StringComparison.OrdinalIgnoreCase)
                        ? TransactionType.Income : TransactionType.Expense;
                    list.Add(new QuickAdd(parsed.Keyword?.Trim() ?? "", parsed.AmountMinor, currency, type, null));
                }
            }
            return list;
        }
        catch (Exception ex)
        {
            _log.LogWarning(ex, "AI bank statement parse failed");
            return null;
        }
    }

    public async Task<LuyKnhom.Api.Dtos.ReceiptParsedResultDto?> ParseReceiptItemsAsync(string base64Image, CancellationToken ct)
    {
        if (!IsEnabled || string.IsNullOrWhiteSpace(base64Image)) return null;

        var prompt =
            "You are an advanced AI Cambodian finance receipt parser. " + LanguageRule + "\n" +
            "Read the receipt image. Extract the Merchant Name EXACTLY AS WRITTEN in Khmer or English. " +
            "Extract the Total Amount (KHR or USD). " +
            "Most importantly, extract every individual line item from the receipt with its name and price. " +
            "Convert all prices to a minor integer (KHR = whole number; USD = total*100, e.g. $10.50 -> 1050).\n" +
            "Return JSON:\n" +
            "{\n" +
            "  \"merchantName\": \"Name\",\n" +
            "  \"totalAmountMinor\": number,\n" +
            "  \"currency\": \"KHR\" or \"USD\",\n" +
            "  \"items\": [\n" +
            "    { \"name\": \"Item 1\", \"priceMinor\": number },\n" +
            "    { \"name\": \"Item 2\", \"priceMinor\": number }\n" +
            "  ]\n" +
            "}\n" +
            "Return ONLY the raw JSON. No markdown.";

        try
        {
            var raw = await _chat.CompleteVisionAsync("", prompt, Convert.FromBase64String(base64Image), "image/jpeg",
                temperature: 0.1f, maxOutputTokens: null, ct);
            if (raw is null) return null;
            raw = raw.Trim();
            if (raw.StartsWith("```json"))
            {
                raw = raw.Substring(7);
                if (raw.EndsWith("```")) raw = raw.Substring(0, raw.Length - 3);
            }
            return JsonSerializer.Deserialize<LuyKnhom.Api.Dtos.ReceiptParsedResultDto>(raw, new JsonSerializerOptions { PropertyNameCaseInsensitive = true });
        }
        catch (Exception ex)
        {
            _log.LogWarning(ex, "AI ParseReceiptItems failed");
            return null;
        }
    }

    public async Task<string?> GenerateInsightAsync(string jsonStats, bool isRoast, bool spellOutNumbers, CancellationToken ct)
    {
        if (!IsEnabled) return null;

        var mode = isRoast ?
            "Roast the user brutally and sarcastically about their spending. Do NOT use any English words. ONLY output Khmer." :
            "Praise or advise the user gently about their spending. Do NOT use any English words. ONLY output Khmer.";

        // When spellOutNumbers is set, force Khmer-word numbers; otherwise keep clean
        // digits/money per KhmerStyle («5,000៛»).
        var numberInstruction = spellOutNumbers
            ? "CRITICAL: You MUST spell out ALL numbers and money amounts using Khmer words (e.g., write 'ប្រាំពាន់រៀល' instead of '5000 រៀល', 'ពីរដុល្លារកន្លះ' instead of '$2.50'). Do NOT use ANY digits (0-9) or symbols like $."
            : "Format money clearly using digits as in KhmerStyle (riel as «5,000៛», dollars as «$2.50»).";

        var prompt =
            $"You are a financial AI assistant. {LanguageRule}\n" +
            $"{mode} Keep it to 1-2 short sentences in Khmer language ONLY.\n" +
            $"{numberInstruction}\n" +
            $"{KhmerStyle}\n\n" +
            $"User's weekly spending stats (JSON):\n{jsonStats}\n\nGenerate the response text directly (no markdown):";

        var raw = await _chat.CompleteTextAsync(prompt, "", temperature: null, maxOutputTokens: null, fast: false, ct);
        return raw?.Trim();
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

        var raw = await _chat.CompleteTextAsync(prompt, question, temperature: null, maxOutputTokens: null, fast: false, ct);
        return raw?.Trim();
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

        var raw = await _chat.CompleteTextAsync(prompt, "", temperature: null, maxOutputTokens: null, fast: false, ct);
        return raw?.Trim();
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

            var rawType = parsed.Type?.Trim() ?? "Expense";
            var type = TransactionType.Expense;
            var isGoal = false;
            if (string.Equals(rawType, "Income", StringComparison.OrdinalIgnoreCase)) type = TransactionType.Income;
            else if (string.Equals(rawType, "Goal", StringComparison.OrdinalIgnoreCase)) isGoal = true;

            var shared = parsed.SharedWith?.Where(s => !string.IsNullOrWhiteSpace(s)).ToList();

            return new QuickAdd(parsed.Keyword?.Trim() ?? "", parsed.AmountMinor, currency, type,
                shared is { Count: > 0 } ? shared : null, isGoal);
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

    public async Task<string?> GenerateCoachCommentAsync(string txDetails, string coachContext, bool isRoast, CancellationToken ct)
    {
        if (!IsEnabled) return null;

        var tone = isRoast 
            ? "You are a witty, sassy, but very natural-sounding Cambodian financial coach. Speak like a real person, using conversational Khmer (e.g. 'បាទ/ចាស', 'មេ', 'ណាស់'). Roast their spending humorously (e.g. 'ចាយទៀតហើយមេ!')."
            : "You are a warm, polite, and highly intelligent human financial assistant. Speak naturally and warmly in conversational Khmer (e.g. 'បាទ/ចាស', 'មេ'). Praise or gently advise them.";

        var prompt = tone + "\n\n" + LanguageRule + "\n" + KhmerStyle +
            $"\n\nNEW TRANSACTION:\n{txDetails}" +
            $"\n\nUSER BUDGET CONTEXT:\n{coachContext}" +
            "\n\nWrite a short, engaging, and very human-like 1-2 sentence response to the user on Telegram. Make it sound like a real person talking naturally.";

        var raw = await _chat.CompleteTextAsync(prompt, "", temperature: null, maxOutputTokens: null, fast: false, ct);
        return raw;
    }

    public async Task<string?> SpeechToTextAsync(byte[] oggData, CancellationToken ct)
    {
        var url = _config["AiServiceUrl"];
        if (string.IsNullOrEmpty(url)) return null;

        try
        {
            using var client = _httpClientFactory.CreateClient();
            using var content = new MultipartFormDataContent();
            using var fileContent = new ByteArrayContent(oggData);
            fileContent.Headers.ContentType = new System.Net.Http.Headers.MediaTypeHeaderValue("audio/ogg");
            content.Add(fileContent, "audio", "voice.ogg");

            var res = await client.PostAsync($"{url.TrimEnd('/')}/stt", content, ct);
            res.EnsureSuccessStatusCode();

            var result = await System.Net.Http.Json.HttpContentJsonExtensions.ReadFromJsonAsync<System.Text.Json.JsonElement>(res.Content, cancellationToken: ct);
            return result.GetProperty("text").GetString();
        }
        catch (Exception ex)
        {
            _log.LogError(ex, "Failed to call /stt on python AI service.");
            return null;
        }
    }

    public async Task<byte[]?> TextToSpeechAsync(string text, CancellationToken ct)
    {
        var url = _config["AiServiceUrl"];
        if (string.IsNullOrEmpty(url)) return null;

        try
        {
            using var client = _httpClientFactory.CreateClient();
            var content = new FormUrlEncodedContent(new[]
            {
                new KeyValuePair<string, string>("text", text)
            });

            var res = await client.PostAsync($"{url.TrimEnd('/')}/tts", content, ct);
            res.EnsureSuccessStatusCode();

            return await res.Content.ReadAsByteArrayAsync(ct);
        }
        catch (Exception ex)
        {
            _log.LogError(ex, "Failed to call /tts on python AI service.");
            return null;
        }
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
