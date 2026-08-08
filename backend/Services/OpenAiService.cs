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
    /// <summary>Like <see cref="ParseTextAsync"/> but handles messages that log SEVERAL
    /// transactions at once ("កាហ្វេ 5000 ហើយបាយ 10000") — returns them all, capped at 5.</summary>
    Task<List<QuickAdd>?> ParseTextMultiAsync(string text, string? userContext, CancellationToken ct);
    /// <summary><paramref name="categoryNames"/> = the user's own category names; when given,
    /// the AI also picks the best-fitting one (returned via <see cref="QuickAdd.Category"/>).</summary>
    Task<QuickAdd?> ParseReceiptAsync(string base64Image, IReadOnlyList<string>? categoryNames, CancellationToken ct);
    Task<LuyKnhom.Api.Dtos.ReceiptParsedResultDto?> ParseReceiptItemsAsync(string base64Image, IReadOnlyList<string>? categoryNames, CancellationToken ct);
    /// <summary>Which of the user's saved products is in this photo? Returns the matching
    /// name from <paramref name="productNames"/>, or null when none clearly matches.</summary>
    Task<string?> IdentifyProductAsync(string base64Image, IReadOnlyList<string> productNames, CancellationToken ct);
    /// <summary>Visual match: compares the query photo against each saved product's OWN
    /// reference photo, so a different photo of the same product still matches. Returns the
    /// matching product name, or null when none is clearly the same item.</summary>
    Task<string?> IdentifyProductByPhotosAsync(byte[] queryImage, IReadOnlyList<(string Name, byte[] Photo)> candidates, CancellationToken ct);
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
        "spacing, or particle mistakes so the final text reads as flawless native Khmer. Output only the corrected text.\n" +
        "10. PARTICLE CHEAT-SHEET (never confuse these):\n" +
        "    - បាន (past/completed) vs នឹង (future) vs កំពុង (ongoing)\n" +
        "    - ឱ្យ (give/let/cause) vs ឲ្យ (same, variant spelling)\n" +
        "    - ត្រូវ (must/should) vs គួរ (should/recommend)\n" +
        "    - ស្រួល (easy/comfortable) vs ងាយ (easy)\n" +
        "11. COMMON MISTAKES TO AVOID:\n" +
        "    - Never write \"ខ្ញុំ បាន ចំណាយ\" (wrong spacing) → correct: \"ខ្ញុំបានចំណាយ\"\n" +
        "    - Never write \"5,000 រៀល\" when spell-out is required → \"ប្រាំពាន់រៀល\"\n" +
        "    - Never mix English inside Khmer sentences unless quoting a proper noun.";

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

    public async Task<List<QuickAdd>?> ParseTextMultiAsync(string text, string? userContext, CancellationToken ct)
    {
        if (!IsEnabled || string.IsNullOrWhiteSpace(text)) return null;

        var prompt =
            "You are an advanced AI transaction parser for a Cambodian finance app. " +
            LanguageRule + "\n" +
            "The message may describe ONE or SEVERAL transactions (\"កាហ្វេ 5000 ហើយបាយ 10000\" is two). " +
            "Return JSON {\"items\":[obj, ...]} with one obj per transaction (max 5), where each obj follows this schema:\n" +
            QuickAddSchema +
            "\nIf the message is not about logging money at all, return {\"items\":[]}.";

        if (!string.IsNullOrWhiteSpace(userContext))
        {
            prompt += "\n\nUSER HABITS CONTEXT (Use this to infer missing details):\n" + userContext;
        }

        var raw = await _chat.CompleteTextAsync(prompt, text, temperature: 0f, maxOutputTokens: 500, fast: true, ct);
        var json = ExtractJson(raw);
        if (json is null) return null;
        try
        {
            var parsed = JsonSerializer.Deserialize<AiQuickAddMultiResult>(json, TolerantJson);
            if (parsed?.Items is not { Count: > 0 }) return null;
            var items = parsed.Items.Take(5)
                .Select(FromAiResult)
                .Where(q => q is not null)
                .Select(q => q!)
                .ToList();
            return items.Count > 0 ? items : null;
        }
        catch (Exception ex)
        {
            _log.LogWarning(ex, "Failed to deserialize AI multi-parse JSON: {Raw}", raw);
            return null;
        }
    }

    private sealed class AiQuickAddMultiResult
    {
        public List<AiQuickAddResult>? Items { get; set; }
    }

    public async Task<QuickAdd?> ParseReceiptAsync(string base64Image, IReadOnlyList<string>? categoryNames, CancellationToken ct)
    {
        if (!IsEnabled || string.IsNullOrWhiteSpace(base64Image)) return null;

        var prompt =
            "You are an expert AI receipt parser for a Cambodian finance app. " + LanguageRule + "\n" +
            "CRITICAL RULES:\n" +
            "1. MERCHANT NAME: Extract EXACTLY as written. Never translate Khmer names (ហាងកាហ្វេ stays ហាងកាហ្វេ, ស៊ុបគោ stays ស៊ុបគោ). Preserve original script and spelling.\n" +
            "2. CURRENCY DETECTION (MUST DO THIS FIRST):\n" +
            "   - Look for ៛, Riel, រៀល, KHR, or រៀល → currency = \"KHR\"\n" +
            "   - Look for $, USD, ដុល្លារ, dollar → currency = \"USD\"\n" +
            "   - Cambodian receipts often print the total in BOTH USD and KHR — use the currency the items are priced in, report only that total.\n" +
            "   - If none visible, default to KHR for numbers > 10000.\n" +
            "3. TOTAL AMOUNT: the printed grand total only (សរុប, Total, Amount Due — ignore subtotal/tax/service/change lines). " +
            "Plain digits only, no commas/symbols; convert Khmer numerals (១២៣ → 123). Never output null for a number.\n" +
            "4. HARD IMAGES: read carefully even when rotated, dim, or crumpled thermal paper. Extract only what is readable — never invent digits or names.\n" +
            CategoryRule(categoryNames, "category", ruleNumber: 5) +
            "Return ONLY this JSON (no markdown, no extra text):\n" +
            "{\n" +
            "  \"keyword\": \"exact merchant or main items\",\n" +
            "  \"amountMinor\": number (KHR=whole, USD=total*100),\n" +
            "  \"currency\": \"KHR\" or \"USD\",\n" +
            "  \"type\": \"Expense\",\n" +
            "  \"category\": \"one Khmer name copied from the CATEGORY list, or null\"\n" +
            "}";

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
                var parsed = JsonSerializer.Deserialize<AiQuickAddResult>(element.GetRawText(), TolerantJson);
                if (parsed?.AmountMinor is > 0)
                {
                    var currency = parsed.Currency?.Trim().ToUpperInvariant() == "USD" ? "USD" : "KHR";
                    var type = string.Equals(parsed.Type?.Trim(), "Income", StringComparison.OrdinalIgnoreCase)
                        ? TransactionType.Income : TransactionType.Expense;
                    list.Add(new QuickAdd(parsed.Keyword?.Trim() ?? "", parsed.AmountMinor.Value, currency, type, null));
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

    public async Task<LuyKnhom.Api.Dtos.ReceiptParsedResultDto?> ParseReceiptItemsAsync(string base64Image, IReadOnlyList<string>? categoryNames, CancellationToken ct)
    {
        if (!IsEnabled || string.IsNullOrWhiteSpace(base64Image)) return null;

        var prompt =
            "You are an expert AI receipt parser for a Cambodian finance app. " + LanguageRule + "\n" +
            "CRITICAL RULES:\n" +
            "1. MERCHANT NAME: Extract EXACTLY as written. Never translate Khmer names (ហាងកាហ្វេ stays ហាងកាហ្វេ). Preserve original script.\n" +
            "2. CURRENCY DETECTION (MUST DO THIS FIRST):\n" +
            "   - Look for ៛, Riel, រៀល, KHR → \"KHR\"\n" +
            "   - Look for $, USD, ដុល្លារ → \"USD\"\n" +
            "   - Cambodian receipts often print the total in BOTH USD and KHR. Use the currency the LINE ITEMS are priced in, and report only that total.\n" +
            "   - If still unclear, default to KHR for totals > 10000.\n" +
            "3. LINE ITEMS: Extract EVERY purchased item with its exact name and FINAL line price. " +
            "A quantity line like «2 x 3,000» means priceMinor 6000 for that line. Skip subtotal/tax/service/discount/change/cash/payment lines.\n" +
            "4. NUMBERS: minor units (KHR = whole riel, USD = cents: $3.50 → 350). Plain digits ONLY — no commas, no symbols. " +
            "Convert Khmer numerals (១២៣ → 123).\n" +
            "5. TOTAL: totalAmountMinor = the printed grand total (សរុប, Total, Grand Total, Amount Due). " +
            "If the grand total is unreadable, use the sum of the items instead. Never output null for a number — omit the field if truly unknown.\n" +
            "6. HARD IMAGES: read carefully even when the photo is rotated, dim, crumpled, or low-contrast thermal paper. " +
            "Extract only what is readable — never invent digits or names.\n" +
            CategoryRule(categoryNames, "suggestedCategory", ruleNumber: 7) +
            "Return ONLY this JSON (no markdown, no extra text):\n" +
            "{\n" +
            "  \"merchantName\": \"exact name as written\",\n" +
            "  \"totalAmountMinor\": number,\n" +
            "  \"currency\": \"KHR\" or \"USD\",\n" +
            "  \"items\": [ { \"name\": \"Item\", \"priceMinor\": number }, ... ],\n" +
            "  \"suggestedCategory\": \"one Khmer name copied from the CATEGORY list, or null\"\n" +
            "}";

        try
        {
            var raw = await _chat.CompleteVisionAsync("", prompt, Convert.FromBase64String(base64Image), "image/jpeg",
                temperature: 0.1f, maxOutputTokens: null, ct);
            var json = ExtractJson(raw);
            if (json is null) return null;

            // Tolerant shape: models return null/strings/missing fields — never crash on them.
            var parsed = JsonSerializer.Deserialize<RawReceipt>(json, TolerantJson);
            if (parsed is null) return null;

            var items = (parsed.Items ?? new())
                .Where(i => !string.IsNullOrWhiteSpace(i.Name) && i.PriceMinor is > 0)
                .Select(i => new LuyKnhom.Api.Dtos.ReceiptItemDto(i.Name!.Trim(), i.PriceMinor!.Value))
                .ToList();

            // Printed grand total wins; fall back to the item sum when it's missing.
            var total = parsed.TotalAmountMinor is > 0 ? parsed.TotalAmountMinor.Value : items.Sum(i => i.PriceMinor);
            if (total <= 0) return null;

            var currency = parsed.Currency?.Trim().ToUpperInvariant() == "USD" ? "USD" : "KHR";
            return new LuyKnhom.Api.Dtos.ReceiptParsedResultDto(
                parsed.MerchantName?.Trim() ?? "",
                total,
                currency,
                items,
                string.IsNullOrWhiteSpace(parsed.SuggestedCategory) ? null : parsed.SuggestedCategory.Trim()
            );
        }
        catch (Exception ex)
        {
            _log.LogWarning(ex, "AI ParseReceiptItems failed");
            return null;
        }
    }

    /// <summary>Accepts numbers-as-strings and is case-insensitive — LLM JSON is never trusted.</summary>
    private static readonly JsonSerializerOptions TolerantJson = new()
    {
        PropertyNameCaseInsensitive = true,
        NumberHandling = System.Text.Json.Serialization.JsonNumberHandling.AllowReadingFromString,
    };

    private sealed class RawReceiptItem
    {
        public string? Name { get; set; }
        public long? PriceMinor { get; set; }
    }

    private sealed class RawReceipt
    {
        public string? MerchantName { get; set; }
        public long? TotalAmountMinor { get; set; }
        public string? Currency { get; set; }
        public List<RawReceiptItem>? Items { get; set; }
        public string? SuggestedCategory { get; set; }
    }

    public async Task<string?> IdentifyProductAsync(string base64Image, IReadOnlyList<string> productNames, CancellationToken ct)
    {
        if (!IsEnabled || string.IsNullOrWhiteSpace(base64Image) || productNames.Count == 0) return null;

        var prompt =
            "You identify products for a Cambodian finance app. The user photographed ONE product/food/drink.\n" +
            "Their saved products:\n" +
            string.Join("\n", productNames.Select(n => "- " + n)) + "\n" +
            "Which saved product is in the photo? Judge by what the item IS (type of food/drink/object), " +
            "not by background or angle. If none of them clearly matches, answer null — never guess.\n" +
            "Return ONLY this JSON (no markdown): {\"product\": \"exact name copied from the list, or null\"}";

        var raw = await _chat.CompleteVisionAsync("", prompt, Convert.FromBase64String(base64Image), "image/jpeg",
            temperature: 0f, maxOutputTokens: 100, ct);
        var json = ExtractJson(raw);
        if (json is null) return null;
        try
        {
            using var doc = JsonDocument.Parse(json);
            if (!doc.RootElement.TryGetProperty("product", out var el) || el.ValueKind != JsonValueKind.String)
                return null;
            var name = el.GetString()?.Trim();
            if (string.IsNullOrWhiteSpace(name) || string.Equals(name, "null", StringComparison.OrdinalIgnoreCase))
                return null;
            // Only accept names that actually exist in the list (exact, then containment).
            return productNames.FirstOrDefault(p => string.Equals(p, name, StringComparison.OrdinalIgnoreCase))
                ?? productNames.FirstOrDefault(p =>
                    p.Contains(name, StringComparison.OrdinalIgnoreCase) ||
                    name.Contains(p, StringComparison.OrdinalIgnoreCase));
        }
        catch (Exception ex)
        {
            _log.LogWarning(ex, "AI IdentifyProduct failed to parse: {Raw}", raw);
            return null;
        }
    }

    /// <summary>Cap on reference photos sent per match — keeps latency/cost bounded while
    /// covering the vast majority of users. Most-recent products win when over the cap.</summary>
    private const int MaxProductPhotos = 12;

    public async Task<string?> IdentifyProductByPhotosAsync(byte[] queryImage, IReadOnlyList<(string Name, byte[] Photo)> candidates, CancellationToken ct)
    {
        if (!IsEnabled || queryImage.Length == 0) return null;
        // Only candidates that actually have a stored photo can be visually matched.
        var withPhotos = candidates.Where(c => c.Photo is { Length: > 0 }).Take(MaxProductPhotos).ToList();
        if (withPhotos.Count == 0) return null;

        var listing = string.Join("\n", withPhotos.Select((c, i) => $"  Image {i + 2} = \"{c.Name}\""));
        var prompt =
            "You match products for a Cambodian finance app.\n" +
            "Image 1 is a product the user just photographed to log an expense.\n" +
            $"The next {withPhotos.Count} image(s) are their saved reference products, in this order:\n" +
            listing + "\n\n" +
            "Decide which saved product (if any) is the SAME item as Image 1. Judge by what the " +
            "product IS — the food/drink/object itself — ignoring background, angle, lighting, and " +
            "minor packaging wear. Two different flavors or brands are NOT the same product. If none " +
            "is clearly the same item, answer null — never guess.\n" +
            "Return ONLY this JSON (no markdown): {\"index\": <the image number 2.." + (withPhotos.Count + 1) + ", or null>}";

        var images = new List<VisionImage> { new(queryImage, "image/jpeg") };
        images.AddRange(withPhotos.Select(c => new VisionImage(c.Photo, "image/jpeg")));

        var raw = await _chat.CompleteVisionMultiAsync("", prompt, images, temperature: 0f, maxOutputTokens: 300, ct);
        _log.LogInformation("IdentifyProductByPhotos: {N} candidates, model replied: {Raw}", withPhotos.Count, raw ?? "(null)");
        var json = ExtractJson(raw);
        if (json is null) return null;
        try
        {
            using var doc = JsonDocument.Parse(json);
            if (!doc.RootElement.TryGetProperty("index", out var el)) return null;
            // The model returns the Image number (2-based); candidate 0 is Image 2.
            if (el.ValueKind == JsonValueKind.Number && el.TryGetInt32(out var imageNum))
            {
                var idx = imageNum - 2;
                if (idx >= 0 && idx < withPhotos.Count) return withPhotos[idx].Name;
            }
            return null;
        }
        catch (Exception ex)
        {
            _log.LogWarning(ex, "AI IdentifyProductByPhotos failed to parse: {Raw}", raw);
            return null;
        }
    }

    /// <summary>
    /// Extra prompt rule that lets the vision model pick a category from the user's
    /// own list. Empty when no categories were supplied (parse still works without it).
    /// </summary>
    private static string CategoryRule(IReadOnlyList<string>? categoryNames, string jsonField, int ruleNumber)
    {
        if (categoryNames is not { Count: > 0 }) return "";
        return $"{ruleNumber}. CATEGORY: Choose the ONE category that best fits this receipt from this exact list:\n" +
               string.Join("\n", categoryNames.Select(n => "   - " + n)) + "\n" +
               $"   Put ONLY the Khmer name, copied EXACTLY as listed, in \"{jsonField}\". " +
               "If none fits or you are unsure, use null. Never invent a new category.\n";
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
            "EXAMPLES (Khmer only, natural tone):\n" +
            "Stats: {\"week\":\"spent 120000 KHR on food\"}\n" +
            "Good: \"អ្នកចំណាយលុយលើអាហារ១២ម៉ឺនរៀលក្នុងមួយសប្តាហ៍។ ព្យាយាមកាត់បន្ថយញ៉ាំខាងក្រៅណាស់។\"\n" +
            "Stats: {\"week\":\"saved 50000 KHR\"}\n" +
            "Good: \"អ្នកសន្សំបាន៥ម៉ឺនរៀល។ ល្អណាស់ បន្តទៀត។\"\n\n" +
            $"User's weekly spending stats (JSON):\n{jsonStats}\n\nGenerate the response text directly (no markdown):";

        var raw = await _chat.CompleteTextAsync(prompt, "", temperature: null, maxOutputTokens: null, fast: false, ct);
        var corrected = await CorrectKhmerAsync(raw?.Trim() ?? "", ct);
        return corrected;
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
            "EXAMPLES:\n" +
            "Q: ខែនេះខ្ញុំចំណាយប៉ុន្មាន?\n" +
            "Good: \"ខែនេះអ្នកចំណាយសរុប ១៥០,០០០៛។\"\n" +
            "Q: How much did I save last month?\n" +
            "Good: \"Last month you saved $45.00.\"\n\n" +
            $"User's finance data (JSON):\n{jsonStats}";

        var raw = await _chat.CompleteTextAsync(prompt, question, temperature: null, maxOutputTokens: null, fast: false, ct);
        var corrected = await CorrectKhmerAsync(raw?.Trim() ?? "", ct);
        return corrected;
    }

    public async Task<string?> AnalyzeDebtExcuseAsync(string excuse, CancellationToken ct)
    {
        if (!IsEnabled || string.IsNullOrWhiteSpace(excuse)) return null;

        var prompt =
            "You are a witty, smart, and somewhat sarcastic AI Debt Analyzer. " + LanguageRule + "\n" +
            "A debtor gave this excuse for not repaying money they owe: " +
            $"\"{excuse}\"\n\n" +
            "Analyze it. If it sounds fake or lame, roast it playfully. If it sounds genuine, be mildly empathetic but firm that they still must pay. " +
            "Write your reply in Khmer, under 3 sentences. " + KhmerStyle + "\n\n" +
            "EXAMPLES:\n" +
            "Excuse: \"ខ្ញុំភ្លេច\"\n" +
            "Good: \"ភ្លេចម្តងៗក៏អាចទៅរួច ប៉ុន្តែប្រាក់នៅតែត្រូវសងណាស់។\"\n" +
            "Excuse: \"គ្មានលុយទេ\"\n" +
            "Good: \"បើគ្មានលុយមែន ចូរប្រាប់ពេលណានឹងសង កុំបាច់និយាយកុហក។\"\n";

        var raw = await _chat.CompleteTextAsync(prompt, "", temperature: null, maxOutputTokens: null, fast: false, ct);
        var corrected = await CorrectKhmerAsync(raw?.Trim() ?? "", ct);
        return corrected;
    }

    /// <summary>Deserialize a model reply into a validated QuickAdd, or null if unusable.</summary>
    private QuickAdd? ToQuickAdd(string? raw)
    {
        var json = ExtractJson(raw);
        if (json is null) return null;

        try
        {
            var parsed = JsonSerializer.Deserialize<AiQuickAddResult>(json, TolerantJson);
            return FromAiResult(parsed);
        }
        catch (Exception ex)
        {
            _log.LogWarning(ex, "Failed to deserialize AI JSON: {Raw}", raw);
            return null;
        }
    }

    /// <summary>Maps one AI item to a QuickAdd; null when the amount is missing/invalid.</summary>
    private static QuickAdd? FromAiResult(AiQuickAddResult? parsed)
    {
        if (parsed?.AmountMinor is not > 0) return null;

        var currency = parsed.Currency?.Trim().ToUpperInvariant() == "USD" ? "USD" : "KHR";

        var rawType = parsed.Type?.Trim() ?? "Expense";
        var type = TransactionType.Expense;
        var isGoal = false;
        if (string.Equals(rawType, "Income", StringComparison.OrdinalIgnoreCase)) type = TransactionType.Income;
        else if (string.Equals(rawType, "Goal", StringComparison.OrdinalIgnoreCase)) isGoal = true;

        var shared = parsed.SharedWith?.Where(s => !string.IsNullOrWhiteSpace(s)).ToList();

        return new QuickAdd(parsed.Keyword?.Trim() ?? "", parsed.AmountMinor.Value, currency, type,
            shared is { Count: > 0 } ? shared : null, isGoal,
            string.IsNullOrWhiteSpace(parsed.Category) ? null : parsed.Category.Trim());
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

    /// <summary>
    /// Lightweight self-correction pass for free-text Khmer output.
    /// Runs on the fast/cheap model with temperature 0 so it only fixes grammar,
    /// spelling, particles, and spacing — never rewrites content.
    /// </summary>
    private async Task<string?> CorrectKhmerAsync(string text, CancellationToken ct)
    {
        if (!IsEnabled || string.IsNullOrWhiteSpace(text)) return text;

        var prompt =
            "Proof-read and correct ONLY the Khmer text below. " +
            "Fix grammar, spelling, particles (បាន/នឹង/កំពុង, ឱ្យ/ត្រូវ/គួរ), word spacing, and unnatural phrasing. " +
            "Do NOT translate, do NOT add English, do NOT change meaning. " +
            "Output ONLY the corrected Khmer text — nothing else, no explanations, no quotes.\n\n" +
            text;

        var corrected = await _chat.CompleteTextAsync(prompt, "", temperature: 0f, maxOutputTokens: null, fast: true, ct);
        return string.IsNullOrWhiteSpace(corrected) ? text : corrected.Trim();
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
            "\n\nWrite a short, engaging, and very human-like 1-2 sentence response to the user on Telegram. Make it sound like a real person talking naturally.\n\n" +
            "EXAMPLES:\n" +
            "Tx: កាហ្វេ 5000៛\n" +
            "Good: \"ចាយកាហ្វេម្តងទៀតហើយមេ! សាកល្បងធ្វើនៅផ្ទះមើលណា។\"\n" +
            "Tx: ប្រាក់ខែ 2000000៛\n" +
            "Good: \"ប្រាក់ខែចូលហើយ! សន្សំមួយផ្នែកណាស់។\"\n";

        var raw = await _chat.CompleteTextAsync(prompt, "", temperature: null, maxOutputTokens: null, fast: false, ct);
        var corrected = await CorrectKhmerAsync(raw?.Trim() ?? "", ct);
        return corrected;
    }

    public async Task<string?> SpeechToTextAsync(byte[] oggData, CancellationToken ct)
    {
        var url = _config["AiServiceUrl"];
        if (string.IsNullOrEmpty(url)) return null;

        try
        {
            using var client = _httpClientFactory.CreateClient();
            AddAiServiceApiKey(client);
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
            AddAiServiceApiKey(client);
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

    private void AddAiServiceApiKey(HttpClient client)
    {
        var key = _config["AiServiceApiKey"];
        if (!string.IsNullOrWhiteSpace(key) && !key.StartsWith("YOUR_", StringComparison.Ordinal))
            client.DefaultRequestHeaders.Add("X-API-Key", key);
    }
}

public class AiQuickAddResult
{
    public string Keyword { get; set; } = "";
    /// <summary>Nullable: models sometimes emit null when unsure — callers must check.</summary>
    public long? AmountMinor { get; set; }
    public string Currency { get; set; } = "KHR";
    public string Type { get; set; } = "Expense";
    public List<string> SharedWith { get; set; } = new();
    public string? Category { get; set; }
}
