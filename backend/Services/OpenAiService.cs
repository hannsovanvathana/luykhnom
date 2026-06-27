using LuyKnhom.Api.Entities;
using LuyKnhom.Api.Services.Bot;
using OpenAI.Audio;
using OpenAI.Chat;
using System.Text.Json;

namespace LuyKnhom.Api.Services;

public interface IAiService
{
    Task<QuickAdd?> TranscribeAndParseAsync(byte[] audioData, string fileName, CancellationToken ct);
    Task<QuickAdd?> ParseReceiptAsync(string base64Image, CancellationToken ct);
    Task<string?> GenerateInsightAsync(string jsonStats, bool isRoast, CancellationToken ct);
    Task<string?> AnalyzeDebtExcuseAsync(string excuse, CancellationToken ct);
}

public class OpenAiService : IAiService
{
    private readonly string _apiKey;

    public OpenAiService(IConfiguration config)
    {
        _apiKey = config["OpenAI:ApiKey"] ?? "";
    }

    public async Task<QuickAdd?> TranscribeAndParseAsync(byte[] audioData, string fileName, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(_apiKey)) return null;

        var audioClient = new AudioClient("whisper-1", _apiKey);
        var chatClient = new ChatClient("gpt-4o", _apiKey);

        // 1. Transcribe with Whisper
        var audioStream = new MemoryStream(audioData);
        var transcriptionOptions = new AudioTranscriptionOptions { ResponseFormat = AudioTranscriptionFormat.Text };
        var transcriptionResult = await audioClient.TranscribeAudioAsync(audioStream, fileName, transcriptionOptions, ct);
        var transcript = transcriptionResult.Value.Text;
        if (string.IsNullOrWhiteSpace(transcript)) return null;

        // 2. Parse Intent with GPT-4o
        var prompt = "You are an advanced AI transaction parser for a Cambodian finance app. " +
            "CRITICAL: You must STRICTLY support ONLY Khmer and English. If the user speaks another language, return an empty JSON. " +
            "Parse the user's message into JSON:\n" +
            "{\n" +
            "  \"keyword\": \"string (A concise summary of the item/merchant in Khmer or English. Clean filler words)\",\n" +
            "  \"amountMinor\": number (KHR goes directly to number ignoring decimals. USD is multiplied by 100 to get cents),\n" +
            "  \"currency\": \"KHR\" or \"USD\",\n" +
            "  \"type\": \"Expense\" or \"Income\",\n" +
            "  \"sharedWith\": [\"array of person names if they mention splitting the bill or owing someone, else empty\"]\n" +
            "}\n" +
            "Examples:\n" +
            "1. 'ទិញកាហ្វេ ៥០០០ រៀល' -> keyword: 'កាហ្វេ', amountMinor: 5000, currency: 'KHR', type: 'Expense'\n" +
            "2. 'Got my salary 500 dollars' -> keyword: 'Salary', amountMinor: 50000, currency: 'USD', type: 'Income'\n" +
            "3. 'ញ៉ាំអីជុំគ្នា ២ម៉ឺន ជាមួយ វឌ្ឍនា' -> keyword: 'ញ៉ាំអី', amountMinor: 20000, currency: 'KHR', type: 'Expense', sharedWith: ['វឌ្ឍនា']\n" +
            "Return ONLY the JSON string. Do not use markdown blocks.";
            
        var chatMessages = new List<ChatMessage>
        {
            new SystemChatMessage(prompt),
            new UserChatMessage(transcript)
        };
        
        var chatResult = await chatClient.CompleteChatAsync(chatMessages, cancellationToken: ct);
        var json = chatResult.Value.Content[0].Text.Trim();
        if (json.StartsWith("```json")) json = json.Substring(7, json.Length - 10).Trim();

        try 
        {
            var parsed = JsonSerializer.Deserialize<AiQuickAddResult>(json, new JsonSerializerOptions { PropertyNameCaseInsensitive = true });
            if (parsed is null || parsed.AmountMinor <= 0) return null;
            return new QuickAdd(parsed.Keyword, parsed.AmountMinor, parsed.Currency, Enum.Parse<TransactionType>(parsed.Type), parsed.SharedWith.Count > 0 ? parsed.SharedWith : null);
        }
        catch 
        {
            return null;
        }
    }

    public async Task<QuickAdd?> ParseReceiptAsync(string base64Image, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(_apiKey)) return null;
        var chatClient = new ChatClient("gpt-4o", _apiKey);
        
        var prompt = "You are an advanced AI Cambodian finance receipt parser. " +
            "CRITICAL: You must STRICTLY support ONLY Khmer and English text. If the receipt is in another language, return an empty JSON. " +
            "Read the receipt image. Extract the Merchant Name, the Total Amount (in KHR or USD), and Categorize it. " +
            "Return JSON:\n" +
            "{\n" +
            "  \"keyword\": \"string (Exact Merchant Name or main items, in Khmer or English)\",\n" +
            "  \"amountMinor\": number (KHR exact number. For USD multiply the total by 100 to get cents. e.g. $10.50 -> 1050),\n" +
            "  \"currency\": \"KHR\" or \"USD\",\n" +
            "  \"type\": \"Expense\"\n" +
            "}\n" +
            "Return ONLY the JSON string. Do not use markdown blocks.";

        var messages = new List<ChatMessage>
        {
            new SystemChatMessage(prompt),
            new UserChatMessage(ChatMessageContentPart.CreateImagePart(BinaryData.FromBytes(Convert.FromBase64String(base64Image)), "image/jpeg"))
        };

        try 
        {
            var chatResult = await chatClient.CompleteChatAsync(messages, cancellationToken: ct);
            var json = chatResult.Value.Content[0].Text.Trim();
            if (json.StartsWith("```json")) json = json.Substring(7, json.Length - 10).Trim();

            var parsed = JsonSerializer.Deserialize<AiQuickAddResult>(json, new JsonSerializerOptions { PropertyNameCaseInsensitive = true });
            if (parsed is null || parsed.AmountMinor <= 0) return null;
            return new QuickAdd(parsed.Keyword, parsed.AmountMinor, parsed.Currency, Enum.Parse<TransactionType>(parsed.Type), null);
        }
        catch 
        {
            return null;
        }
    }

    public async Task<string?> GenerateInsightAsync(string jsonStats, bool isRoast, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(_apiKey)) return null;
        var chatClient = new ChatClient("gpt-4o", _apiKey);

        var persona = isRoast 
            ? "You are a brutally honest, savage, and funny financial AI roast master. You roast the user for their bad spending habits in Khmer. Use emojis. Keep it under 4 sentences. Make it punchy and playful."
            : "You are a highly supportive and wise financial AI coach. You encourage the user to save money and give polite, constructive feedback based on their spending. Write in beautiful, natural Khmer. Use emojis. Keep it under 4 sentences.";

        var prompt = $"{persona}\n\nHere are the user's weekly spending stats in JSON:\n{jsonStats}\n\nAnalyze this and generate your response directly (no markdown blocks, just the text):";

        var messages = new List<ChatMessage> { new SystemChatMessage(prompt) };

        try 
        {
            var chatResult = await chatClient.CompleteChatAsync(messages, cancellationToken: ct);
            return chatResult.Value.Content[0].Text.Trim();
        }
        catch 
        {
            return null;
        }
    }

    public async Task<string?> AnalyzeDebtExcuseAsync(string excuse, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(_apiKey)) return null;
        var chatClient = new ChatClient("gpt-4o", _apiKey);

        var prompt = "You are a witty, smart, and somewhat sarcastic AI Debt Analyzer. " +
                     "A debtor just gave the following excuse for why they can't pay back the money they owe: " +
                     $"\"{excuse}\"\n\n" +
                     "Analyze their excuse. If it sounds fake or lame, roast it playfully. If it sounds genuine, be mildly empathetic but firm that they still need to pay. " +
                     "Write your response in Khmer. Keep it under 3 sentences.";

        var messages = new List<ChatMessage> { new SystemChatMessage(prompt) };
        try 
        {
            var chatResult = await chatClient.CompleteChatAsync(messages, cancellationToken: ct);
            return chatResult.Value.Content[0].Text.Trim();
        }
        catch 
        {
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
