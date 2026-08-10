using System.Collections.Concurrent;
using System.Globalization;
using LuyKnhom.Api.Auth;
using LuyKnhom.Api.Data;
using LuyKnhom.Api.Dtos;
using LuyKnhom.Api.Entities;
using LuyKnhom.Api.Services;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using Telegram.Bot;
using Telegram.Bot.Polling;
using Telegram.Bot.Types;
using Telegram.Bot.Types.Enums;
using Telegram.Bot.Types.ReplyMarkups;

namespace LuyKnhom.Api.Services.Bot;

/// <summary>
/// Long-polling bot. Registers slash commands with Telegram on startup so the
/// in-chat command menu shows them, then handles each command. Free-text
/// messages still fall through to the quick-add parser ("កាហ្វេ 5000").
/// No-op when the bot token is not configured.
/// </summary>
public partial class TelegramBotHostedService : BackgroundService
{
    private readonly ITelegramSender _sender;
    private readonly IServiceScopeFactory _scopes;
    private readonly TelegramOptions _options;
    private readonly ILogger<TelegramBotHostedService> _log;
    private readonly IDebtLinkToken _debtLinks;

    // Debtors who tapped "សងមួយផ្នែក" — their next text message is the partial amount.
    private static readonly ConcurrentDictionary<long, long> _pendingPartial = new();

    // Photos the bot couldn't recognize: after the user taps "teach", their next text
    // ("កាហ្វេ 5000") names + prices the product and the photo is saved as a Product.
    private sealed class PendingTeach
    {
        public long ChatId;
        public byte[] ImageBytes = [];   // already compressed to the storage policy
        public bool Awaiting;            // false until the user taps the teach button
    }
    private static readonly ConcurrentDictionary<long, PendingTeach> _pendingTeach = new();

    /// <summary>Slim projection of a saved product for the photo-match fast path.
    /// Carries all (up to 3) photos — extra angles make the visual match stronger.</summary>
    private sealed record ProductPick(string Name, long PriceMinor, string Currency, long? CategoryId,
        byte[]? Photo, byte[]? Photo2 = null, byte[]? Photo3 = null);

    /// <summary>Runs the AI product match without ever throwing — a failure just means
    /// "no match" and the receipt fallback chain continues. Prefers VISUAL matching against
    /// each product's stored photo (a new photo of the same item still matches), falling
    /// back to name-only for photo-less products.</summary>
    private async Task<string?> IdentifyProductSafeAsync(IAiService ai, byte[] queryBytes, string base64Image, List<ProductPick> products, CancellationToken ct)
    {
        try
        {
            // One candidate per stored photo (a product with 3 angles contributes 3),
            // so any angle of the same item can match the incoming picture. Slot-major
            // order (all primaries first, then 2nd/3rd angles): the identifier caps the
            // photo count, and primaries must win that budget so extra angles never
            // crowd out a DIFFERENT product's only photo.
            var withPhotos = new[] { 0, 1, 2 }
                .SelectMany(slot => products.Select(p =>
                    (p.Name, Photo: slot switch { 0 => p.Photo, 1 => p.Photo2, _ => p.Photo3 })))
                .Where(t => t.Photo is { Length: > 0 })
                .Select(t => (t.Name, t.Photo!))
                .ToList();
            if (withPhotos.Count > 0)
            {
                var visual = await ai.IdentifyProductByPhotosAsync(queryBytes, withPhotos, ct);
                if (visual is not null) return visual;
            }

            var nameOnly = products
                .Where(p => p.Photo is not { Length: > 0 } && p.Photo2 is not { Length: > 0 } && p.Photo3 is not { Length: > 0 })
                .Select(p => p.Name).ToList();
            if (nameOnly.Count > 0) return await ai.IdentifyProductAsync(base64Image, nameOnly, ct);
            return null;
        }
        catch (Exception ex)
        {
            _log.LogWarning(ex, "Parallel product identify failed");
            return null;
        }
    }

    // Lightweight per-chat conversation state (Idle / SplittingReceipt / AwaitingCategory …)
    // Lets us edit the same message instead of spawning new ones during multi-step flows.
    private static readonly ConcurrentDictionary<long, ChatSession> _chatSessions = new();

    // AI Interactive Bill Splitting Sessions
    public class ReceiptSplitSession
    {
        public string Id { get; set; } = Guid.NewGuid().ToString("N").Substring(0, 8);
        public long UserId { get; set; }
        public long ChatId { get; set; }
        public int MessageId { get; set; }
        public ReceiptParsedResultDto Receipt { get; set; } = null!;
        public Dictionary<int, long> ItemAssignments { get; set; } = new(); // itemIndex -> PersonId (0 = Me)
        public List<Person> Friends { get; set; } = new();
        /// <summary>Original receipt photo — attached to the expense on confirm.</summary>
        public byte[]? ImageBytes { get; set; }
        /// <summary>AI-suggested category (already resolved to the user's own id) — used on confirm.</summary>
        public long? CategoryId { get; set; }
    }
    private static readonly ConcurrentDictionary<string, ReceiptSplitSession> _splitSessions = new();

    public TelegramBotHostedService(
        ITelegramSender sender,
        IServiceScopeFactory scopes,
        IOptions<TelegramOptions> options,
        IDebtLinkToken debtLinks,
        ILogger<TelegramBotHostedService> log)
    {
        _sender = sender;
        _scopes = scopes;
        _options = options.Value;
        _debtLinks = debtLinks;
        _log = log;
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        if (!_sender.IsEnabled || _sender.Client is null)
        {
            _log.LogInformation("Telegram bot disabled (no token) — polling not started.");
            return;
        }

        // Register the visible command menu with Telegram so users see suggestions.
        try
        {
            var menuUrl = _options.MiniAppUrl;
            if (!string.IsNullOrWhiteSpace(menuUrl))
            {
                var bustedUrl = menuUrl.Contains('?') 
                    ? $"{menuUrl}&v={DateTimeOffset.UtcNow.ToUnixTimeMilliseconds()}" 
                    : $"{menuUrl}?v={DateTimeOffset.UtcNow.ToUnixTimeMilliseconds()}";
                
                await _sender.Client.SetChatMenuButton(
                    menuButton: new MenuButtonWebApp { Text = "LuyKnhom", WebApp = new WebAppInfo { Url = bustedUrl } },
                    cancellationToken: stoppingToken);
                _log.LogInformation("Updated Chat Menu Button with cache-busting URL.");
            }

            await _sender.Client.SetMyCommands(
                [
                    new() { Command = "start", Description = "ចាប់ផ្តើមប្រើប្រាស់ (Start)" },
                    new() { Command = "quick", Description = "កត់ត្រារហ័ស ១ប៊ូតុង (Quick log)" },
                    new() { Command = "scan", Description = "ស្កែនវិក្កយបត្រ AI (Scan receipt)" },
                    new() { Command = "help", Description = "ជំនួយ (Help)" },
                    new() { Command = "today", Description = "ចំណាយថ្ងៃនេះ (Today)" },
                    new() { Command = "balance", Description = "សមតុល្ប៍ (Balance)" },
                    new() { Command = "report", Description = "របាយការណ៍ (Report)" },
                    new() { Command = "debts", Description = "បំណុល (Debts)" },
                    new() { Command = "goals", Description = "គោលដៅសន្សំ (Goals)" },
                    new() { Command = "budget", Description = "កញ្ចប់លុយ (Budgets)" },
                    new() { Command = "undo", Description = "លុបចុងក្រោយ (Undo)" },
                    new() { Command = "settings", Description = "ការកំណត់ (Settings)" }
                ],
                cancellationToken: stoppingToken);
        }
        catch (Exception ex)
        {
            _log.LogWarning(ex, "SetMyCommands failed (non-fatal).");
        }

        var options = new ReceiverOptions { AllowedUpdates = [UpdateType.Message, UpdateType.CallbackQuery, UpdateType.InlineQuery] };
        _sender.Client.StartReceiving(HandleUpdateAsync, HandleErrorAsync, options, stoppingToken);
        _log.LogInformation("Telegram bot polling started.");
    }

    private Task HandleErrorAsync(ITelegramBotClient bot, Exception ex, CancellationToken ct)
    {
        _log.LogWarning(ex, "Bot polling error");
        return Task.CompletedTask;
    }

    // Telegram's receiver invokes this for each update and awaits it before pulling
    // the next one — so one slow update (photo OCR, PDF parse — multi-second)
    // would stall every other user's reply. Dispatch each update onto its own task so
    // processing runs concurrently and the poller is immediately free for the next
    // message. Per-user state (_pendingPartial, _splitSessions) is already in
    // thread-safe ConcurrentDictionaries, and each handler opens its own DI scope.
    private Task HandleUpdateAsync(ITelegramBotClient bot, Update update, CancellationToken ct)
    {
        _ = Task.Run(async () =>
        {
            try { await ProcessUpdateAsync(bot, update, ct); }
            catch (Exception ex) { _log.LogError(ex, "Bot update processing failed"); }
        }, ct);
        return Task.CompletedTask;
    }

    private async Task ProcessUpdateAsync(ITelegramBotClient bot, Update update, CancellationToken ct)
    {
        // Inline-button taps (e.g. quick-add Undo) arrive as callback queries.
        if (update.CallbackQuery is { } cq)
        {
            try { await HandleCallbackQueryAsync(bot, cq, ct); }
            catch (Exception ex) { _log.LogError(ex, "Bot callback handling failed"); }
            return;
        }

        // Inline queries for bill splitting
        if (update.InlineQuery is { } iq)
        {
            try { await HandleInlineQueryAsync(bot, iq, ct); }
            catch (Exception ex) { _log.LogError(ex, "Bot inline query handling failed"); }
            return;
        }

        if (update.Message is not { } msg) return;
        var fromId = msg.From?.Id ?? msg.Chat.Id;

        // Voice Message handling
        if (msg.Voice is not null)
        {
            if (_sender.Client is null) return;
            try
            {
                var fileId = msg.Voice.FileId;
                var file = await _sender.Client.GetFile(fileId, ct);
                
                using var ms = new MemoryStream();
                await _sender.Client.DownloadFile(file.FilePath!, ms, ct);
                var oggData = ms.ToArray();

                using var scope = _scopes.CreateScope();
                var ai = scope.ServiceProvider.GetRequiredService<IAiService>();
                
                // 1. Speech to Text
                var transcribedText = await ai.SpeechToTextAsync(oggData, ct);
                if (string.IsNullOrWhiteSpace(transcribedText))
                {
                    await _sender.Client.SendMessage(msg.Chat.Id, "សុំទោស ខ្ញុំស្ដាប់មិនបានទេ។", cancellationToken: ct);
                    return;
                }

                // 2. We treat the transcribed text just like a normal text message
                msg.Text = transcribedText;
                await _sender.Client.SendMessage(msg.Chat.Id, $"<i>{transcribedText}</i>", parseMode: Telegram.Bot.Types.Enums.ParseMode.Html, cancellationToken: ct);
                
                // We let it fall through to normal text processing, but wait, normal text processing is below. 
                // Actually, if we want a direct voice reply, we should intercept the response!
                // But this bot's architecture uses ParseTextAsync which directly adds transactions.
                // Let's just fall through so it processes `msg.Text = text`.
            }
            catch (Exception ex)
            {
                _log.LogError(ex, "Failed to process voice message");
                return;
            }
        }

        // Receipt OCR accepts both a normal Telegram photo and an image sent as a
        // document/file. Previously image documents fell into the PDF branch and
        // returned silently, which made the scanner look broken.
        var receiptImageFileId = msg.Photo?.LastOrDefault()?.FileId;
        if (receiptImageFileId is null
            && msg.Document is { } imageDocument
            && (imageDocument.MimeType?.StartsWith("image/", StringComparison.OrdinalIgnoreCase) == true
                || imageDocument.FileName?.EndsWith(".jpg", StringComparison.OrdinalIgnoreCase) == true
                || imageDocument.FileName?.EndsWith(".jpeg", StringComparison.OrdinalIgnoreCase) == true
                || imageDocument.FileName?.EndsWith(".png", StringComparison.OrdinalIgnoreCase) == true
                || imageDocument.FileName?.EndsWith(".webp", StringComparison.OrdinalIgnoreCase) == true))
        {
            receiptImageFileId = imageDocument.FileId;
        }

        if (receiptImageFileId is not null)
        {
            if (_sender.Client is null) return;
            try
            {
                var file = await _sender.Client.GetFile(receiptImageFileId, ct);
                using var ms = new MemoryStream();
                await _sender.Client.DownloadFile(file.FilePath!, ms, ct);
                var downloadedBytes = ms.ToArray();
                if (downloadedBytes.Length == 0 || downloadedBytes.Length > ImageCompressor.MaxInputBytes)
                {
                    await _sender.Client.SendMessage(msg.Chat.Id,
                        "រូបភាពធំពេក ឬទទេ។ សូមផ្ញើ JPG/PNG ដែលមានទំហំតិចជាង 15 MB។",
                        cancellationToken: ct);
                    return;
                }

                // Normalize every supported image to a reasonably-sized JPEG before
                // vision OCR. This fixes rotated phone photos and avoids provider timeouts
                // caused by full-resolution document uploads.
                var imageBytes = await ImageCompressor.CompressAsync(downloadedBytes, ct);
                var base64Image = Convert.ToBase64String(imageBytes);

                using var scope = _scopes.CreateScope();
                var ai = scope.ServiceProvider.GetRequiredService<IAiService>();
                var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();

                if (!ai.IsEnabled)
                {
                    _log.LogError("Receipt scan requested by {Uid}, but no AI vision provider is configured", fromId);
                    await _sender.Client.SendMessage(msg.Chat.Id,
                        "មុខងារស្កែនវិក្កយបត្រមិនទាន់បានភ្ជាប់ AI នៅម៉ាស៊ីនមេទេ។ សូមកត់ត្រាដោយអក្សរ ឬបើក Mini App ជាបណ្ដោះអាសន្ន។",
                        cancellationToken: ct);
                    return;
                }

                // Show typing indicator
                await _sender.Client.SendChatAction(msg.Chat.Id, ChatAction.Typing, cancellationToken: ct);

                // The user's expense categories go into the AI prompt so it can pick one
                // straight from the image (unlinked users just parse without a category).
                var user = await db.Users.FirstOrDefaultAsync(u => u.TelegramUserId == fromId, ct);
                var cats = user is null
                    ? new List<Category>()
                    : await db.Categories
                        .Where(c => (c.UserId == null || c.UserId == user.Id) && c.Type == TransactionType.Expense)
                        .ToListAsync(ct);
                var catNames = CategoryNameMatcher.ToPromptNames(cats);

                // The user's saved products, loaded up front so the AI product match can
                // run in PARALLEL with the receipt parse — a taught-product photo then
                // answers after one AI round-trip instead of three sequential ones.
                var products = user is null
                    ? new List<ProductPick>()
                    : await db.Products.AsNoTracking()
                        .Where(p => p.UserId == user.Id)
                        .OrderByDescending(p => p.UpdatedAt)   // most-recent win under the photo cap
                        .Select(p => new ProductPick(p.Name, p.PriceMinor, p.Currency, p.CategoryId, p.ImageData, p.ImageData2, p.ImageData3))
                        .ToListAsync(ct);
                var identifyTask = products.Count == 0
                    ? Task.FromResult<string?>(null)
                    : IdentifyProductSafeAsync(ai, imageBytes, base64Image, products, ct);

                // Product match is AUTHORITATIVE. The receipt parse runs in parallel, but if the
                // photo visually matches a taught product we log THAT and stop — otherwise the
                // receipt parser can misread a single product's label as a multi-item "receipt"
                // and hijack the flow (the #1 reason a product photo came back unrecognized).
                var receiptTask = ai.ParseReceiptItemsAsync(base64Image, catNames, ct);
                var matchName = await identifyTask;
                _log.LogInformation("Photo scan for {Uid}: {Count} products ({WithPhoto} w/photo); visual match = {Match}",
                    fromId, products.Count, products.Count(p => p.Photo is { Length: > 0 }), matchName ?? "(none)");
                if (matchName is not null && products.FirstOrDefault(p => p.Name == matchName) is { } matched)
                {
                    var matchedCatName = matched.CategoryId is { } mcid
                        ? cats.FirstOrDefault(c => c.Id == mcid)?.NameKh : null;
                    await HandleParsedQuickAddAsync(msg.Chat.Id, fromId,
                        new QuickAdd(matched.Name, matched.PriceMinor, matched.Currency,
                            TransactionType.Expense, Category: matchedCatName),
                        msg.MessageId, ct, imageBytes);
                    return;
                }

                var parsed = await receiptTask;
                if (parsed == null || parsed.Items == null || parsed.Items.Count == 0)
                {
                    // Fallback to basic receipt parser
                    var basicParsed = await ai.ParseReceiptAsync(base64Image, catNames, ct);
                    if (basicParsed != null)
                    {
                        await HandleParsedQuickAddAsync(msg.Chat.Id, fromId, basicParsed, msg.MessageId, ct, imageBytes);
                        return;
                    }

                    // Linked users get offered the teach-once flow: keep the photo and
                    // let them save it as a Product (photo + price) right in the chat.
                    if (user is not null)
                    {
                        var compressed = await ImageCompressor.CompressAsync(imageBytes, ct);
                        _pendingTeach[fromId] = new PendingTeach { ChatId = msg.Chat.Id, ImageBytes = compressed };
                        var teachKb = new InlineKeyboardMarkup(new[]
                        {
                            new[]
                            {
                                InlineKeyboardButton.WithCallbackData("➕ រក្សាទុកជាផលិតផល", "teach_yes"),
                                InlineKeyboardButton.WithCallbackData("✖️ ទេ", "teach_no"),
                            }
                        });
                        await _sender.Client.SendMessage(msg.Chat.Id,
                            "ខ្ញុំមើលរូបនេះមិនស្គាល់ទេ។ ចង់បង្រៀនខ្ញុំ រក្សាទុកជាផលិតផល (រូប + តម្លៃ) ដើម្បីកត់ត្រាដោយរូបថតលើកក្រោយទេ?",
                            replyMarkup: teachKb, cancellationToken: ct);
                        return;
                    }

                    var errReply = await _sender.Client.SendMessage(msg.Chat.Id, "សុំទោស ខ្ញុំមើលវិក្កយបត្រនេះមិនយល់ទេ។", cancellationToken: ct);
                    ScheduleMessagesDeletion(msg.Chat.Id, new List<int> { msg.MessageId, errReply.MessageId }, 15);
                    return;
                }

                if (user == null)
                {
                    await SendWithAppButtonAsync(msg.Chat.Id,
                        "ខ្ញុំអានវិក្កយបត្របានហើយ ប៉ុន្តែគណនី Telegram មិនទាន់ភ្ជាប់ទេ។ សូមបើក Mini App ម្ដង រួចផ្ញើរូបនេះឡើងវិញ។",
                        Telegram.Bot.Types.Enums.ParseMode.None, ct);
                    return;
                }
                var friends = await db.Persons.Where(p => p.UserId == user.Id).ToListAsync(ct);

                var splitSession = new ReceiptSplitSession
                {
                    UserId = user.Id,
                    ChatId = msg.Chat.Id,
                    // 0 = "no menu message yet": the split menu must be SENT as a new
                    // message first (we can never edit the user's own photo message).
                    MessageId = 0,
                    Receipt = parsed,
                    Friends = friends,
                    ImageBytes = imageBytes,
                    CategoryId = CategoryNameMatcher.Match(cats, parsed.SuggestedCategory)?.Id
                };
                _splitSessions[splitSession.Id] = splitSession;

                await SendReceiptSplitMenuAsync(splitSession, ct);
            }
            catch (Exception ex)
            {
                _log.LogError(ex, "Failed to process photo message");
                try
                {
                    await _sender.Client.SendMessage(msg.Chat.Id,
                        "ស្កែនវិក្កយបត្រមិនបានទេ។ សូមសាករូបច្បាស់ជាងនេះ ឬផ្ញើជា JPG/PNG ម្ដងទៀត។",
                        cancellationToken: ct);
                }
                catch { }
            }
            return;
        }

        // Document Message handling (Bank Statements PDF)
        if (msg.Document is not null)
        {
            if (_sender.Client is null) return;
            var doc = msg.Document;
            
            // Only accept PDF
            if (!string.Equals(doc.MimeType, "application/pdf", StringComparison.OrdinalIgnoreCase) && 
                !(doc.FileName?.EndsWith(".pdf", StringComparison.OrdinalIgnoreCase) ?? false))
            {
                return;
            }

            try
            {
                var file = await _sender.Client.GetFile(doc.FileId, ct);
                using var ms = new MemoryStream();
                await _sender.Client.DownloadFile(file.FilePath!, ms, ct);
                var pdfBytes = ms.ToArray();

                await _sender.Client.SendChatAction(msg.Chat.Id, ChatAction.Typing, cancellationToken: ct);
                var processingMsg = await _sender.Client.SendMessage(msg.Chat.Id, "⏳ កំពុងអានឯកសារ PDF របស់អ្នក...", cancellationToken: ct);

                // Extract text using PdfPig
                string extractedText = "";
                try 
                {
                    using var pdfDocument = UglyToad.PdfPig.PdfDocument.Open(pdfBytes);
                    foreach (var page in pdfDocument.GetPages())
                    {
                        extractedText += page.Text + "\n";
                    }
                }
                catch (Exception pdfEx)
                {
                    _log.LogError(pdfEx, "Failed to parse PDF using PdfPig");
                    await _sender.Client.EditMessageText(msg.Chat.Id, processingMsg.MessageId, "សុំទោស ខ្ញុំមិនអាចអានឯកសារ PDF នេះបានទេ។", cancellationToken: ct);
                    return;
                }

                if (string.IsNullOrWhiteSpace(extractedText))
                {
                    await _sender.Client.EditMessageText(msg.Chat.Id, processingMsg.MessageId, "សុំទោស ខ្ញុំមិនអាចទាញយកអត្ថបទពី PDF នេះបានទេ (ប្រហែលជាវាជារូបភាព)។", cancellationToken: ct);
                    return;
                }
                
                // Truncate to reasonable length for LLM (e.g., first 15,000 chars)
                if (extractedText.Length > 15000) extractedText = extractedText.Substring(0, 15000);

                using var scope = _scopes.CreateScope();
                var ai = scope.ServiceProvider.GetRequiredService<IAiService>();
                var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
                
                var parsedList = await ai.ParseBankStatementAsync(extractedText, ct);
                if (parsedList == null || parsedList.Count == 0)
                {
                    await _sender.Client.EditMessageText(msg.Chat.Id, processingMsg.MessageId, "ខ្ញុំមិនឃើញមានប្រតិបត្តិការហិរញ្ញវត្ថុក្នុងឯកសារនេះទេ។", cancellationToken: ct);
                    return;
                }

                var user = await db.Users.FirstOrDefaultAsync(u => u.TelegramUserId == fromId, ct);
                if (user == null) return;
                
                // Save them as a Session to confirm later (Similar to Receipt Split session)
                var sessionId = Guid.NewGuid().ToString("N").Substring(0, 8);
                var txService = scope.ServiceProvider.GetRequiredService<ITransactionService>();
                
                int savedCount = 0;
                long totalMinor = 0;
                foreach(var tx in parsedList)
                {
                    var rate = tx.Currency == "USD" ? _options.UsdToKhrRate : 1m;
                    await txService.CreateAsync(user.Id, new CreateTransactionDto(
                        tx.Type, tx.AmountMinor, tx.Currency, null, tx.Keyword, DateTime.UtcNow, rate));
                    savedCount++;
                    totalMinor += tx.AmountMinor;
                }

                var summary = $"បានបញ្ចូលប្រតិបត្តិការចំនួន {savedCount} ពីរបាយការណ៍ធនាគារដោយស្វ័យប្រវត្តិ។\n\nសូមពិនិត្យមើលក្នុងកម្មវិធី។";
                
                await _sender.Client.EditMessageText(msg.Chat.Id, processingMsg.MessageId, summary, cancellationToken: ct);
            }
            catch (Exception ex)
            {
                _log.LogError(ex, "Failed to process document message");
            }
            return;
        }

        var text = msg.Text?.Trim();
        if (string.IsNullOrWhiteSpace(text)) return;

        // Instant feedback: show "typing…" the moment a message arrives. Fire-and-forget
        // (not awaited) so it adds no latency to the actual reply, but the user sees the
        // bot react immediately instead of staring at a silent chat.
        if (_sender.Client is not null)
            _ = _sender.Client.SendChatAction(msg.Chat.Id, ChatAction.Typing, cancellationToken: ct);

        // --- Lightweight session state routing (single-message flows) ---
        var session = _chatSessions.GetValueOrDefault(msg.Chat.Id, new ChatSession(ChatSessionState.Idle));
        if (session.State != ChatSessionState.Idle && !text.StartsWith('/'))
        {
            // Route based on active state; if the flow handles it, return early.
            if (session.State == ChatSessionState.AwaitingPartialAmount &&
                _pendingPartial.TryGetValue(fromId, out var pendingDebtId))
            {
                try { await HandlePartialAmountReplyAsync(msg.Chat.Id, fromId, pendingDebtId, text, ct); }
                catch (Exception ex) { _log.LogError(ex, "Partial-amount reply handling failed"); }
                _chatSessions.TryRemove(msg.Chat.Id, out _);
                return;
            }

            // Other states (SplittingReceipt, AwaitingCategory) are handled via callback buttons.
            // Free-text while in those states is ignored or prompts /cancel.
            if (_sender.Client is not null)
            {
                await _sender.Client.SendMessage(msg.Chat.Id,
                    "សូមប្រើប៊ូតុង ឬ វាយ /cancel ដើម្បីបោះបង់។", cancellationToken: ct);
            }
            return;
        }

        // A debtor typing the amount after tapping "សងមួយផ្នែក" (partial payment).
        if (!text.StartsWith('/') && _pendingPartial.TryGetValue(fromId, out var pendingPartialDebtId))
        {
            try { await HandlePartialAmountReplyAsync(msg.Chat.Id, fromId, pendingPartialDebtId, text, ct); }
            catch (Exception ex) { _log.LogError(ex, "Partial-amount reply handling failed"); }
            return;
        }

        // The user tapped "teach me" on an unrecognized photo — this text is "name price".
        if (!text.StartsWith('/') && _pendingTeach.TryGetValue(fromId, out var pendingTeach) && pendingTeach.Awaiting)
        {
            try { await HandleTeachProductReplyAsync(msg.Chat.Id, fromId, pendingTeach, text, ct); }
            catch (Exception ex) { _log.LogError(ex, "Teach-product reply handling failed"); }
            return;
        }

        try
        {
            // A command may look like "/help" or "/help@luyknhombot" — strip the suffix.
            if (text.StartsWith('/'))
            {
                var (cmd, rest) = SplitCommand(text);
                Message? response = null;
                switch (cmd)
                {
                    case "/start":
                        response = await HandleStartAsync(msg.Chat.Id, fromId, rest, ct);
                        break;
                    case "/help":
                        response = await SendHelpAsync(msg.Chat.Id, ct);
                        break;
                    case "/app":
                        response = await SendAppAsync(msg.Chat.Id, ct);
                        break;
                    case "/balance":
                        response = await SendBalanceAsync(msg.Chat.Id, fromId, ct);
                        break;
                    case "/report":
                        response = await SendReportAsync(msg.Chat.Id, fromId, ct);
                        break;
                    case "/today":
                        response = await SendTodayAsync(msg.Chat.Id, fromId, ct);
                        break;
                    case "/quick":
                        response = await SendQuickPresetsAsync(msg.Chat.Id, fromId, ct);
                        break;
                    case "/scan":
                        response = await SendScanHintAsync(msg.Chat.Id, ct);
                        break;
                    case "/undo":
                        response = await HandleUndoAsync(msg.Chat.Id, fromId, ct);
                        break;
                    case "/budget":
                    case "/budgets":
                        response = await SendBudgetAsync(msg.Chat.Id, fromId, ct);
                        break;
                    case "/goals":
                    case "/goal":
                        response = await SendGoalsAsync(msg.Chat.Id, fromId, ct);
                        break;
                    case "/ask":
                        response = await SendAskAsync(msg.Chat.Id, fromId, rest, ct);
                        break;
                    case "/debts":
                        // Sends one message per debt with inline actions — handled fully here.
                        await SendDebtsAsync(msg.Chat.Id, fromId, ct);
                        return;
                    case "/collect":
                        await SendCollectAsync(msg.Chat.Id, fromId, ct);
                        return;
                    case "/cancel":
                        _chatSessions.TryRemove(msg.Chat.Id, out _);
                        _pendingPartial.TryRemove(fromId, out _);
                        _pendingTeach.TryRemove(fromId, out _);
                        response = await _sender.Client!.SendMessage(msg.Chat.Id, "បោះបង់រួចរាល់។", cancellationToken: ct);
                        break;
                    case "/roast":
                        response = await HandleRoastToggleAsync(msg.Chat.Id, fromId, ct);
                        break;
                    case "/export":
                        response = await SendExportAsync(msg.Chat.Id, fromId, ct);
                        break;
                    default:
                        if (_sender.Client is not null)
                        {
                            response = await _sender.Client.SendMessage(msg.Chat.Id,
                                "ពាក្យបញ្ជានេះមិនស្គាល់ទេ។ ប្រើ /help ដើម្បីមើលបញ្ជី។", cancellationToken: ct);
                        }
                        break;
                }

                if (response is not null)
                {
                    // /ask answers are worth keeping; everything else self-cleans to keep the chat tidy.
                    if (cmd != "/ask")
                    {
                        var delay = cmd == "/start" && rest.StartsWith("debt_") ? 300 : 60;
                        ScheduleMessagesDeletion(msg.Chat.Id, new List<int> { msg.MessageId, response.MessageId }, delay);
                    }
                }
                return;
            }

            // Free text → quick-add parser. Multiple lines = batch entry (one item per
            // line), so users can paste/type several at once: "កាហ្វេ 5000\nបាយ 6000".
            var lines = text.Split('\n', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);
            if (lines.Length > 1)
            {
                foreach (var line in lines)
                    await HandleQuickAddAsync(msg.Chat.Id, fromId, line, msg.MessageId, ct);
            }
            else
            {
                await HandleQuickAddAsync(msg.Chat.Id, fromId, text, msg.MessageId, ct);
            }
        }
        catch (Exception ex)
        {
            _log.LogError(ex, "Bot update handling failed");
        }
    }

    /// <summary>Deletes the user's most recent normal (non-transfer) transaction — a typed
    /// alternative to the per-entry "មិនយក" button that works any time.</summary>
    private async Task<Message?> HandleUndoAsync(long chatId, long fromId, CancellationToken ct)
    {
        if (_sender.Client is null) return null;
        using var scope = _scopes.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var txService = scope.ServiceProvider.GetRequiredService<ITransactionService>();

        var user = await db.Users.FirstOrDefaultAsync(u => u.TelegramUserId == fromId, ct);
        if (user is null) return await _sender.Client.SendMessage(chatId, "សូមចុច /start ជាមុនសិន។", cancellationToken: ct);

        // Most recent entry, excluding debt-financing transfers (those are undone via /debts).
        var last = await db.Transactions
            .Where(t => t.UserId == user.Id && !t.IsTransfer)
            .OrderByDescending(t => t.Id)
            .FirstOrDefaultAsync(ct);
        if (last is null) return await _sender.Client.SendMessage(chatId, "គ្មានប្រតិបត្តិការសម្រាប់លុបទេ។", cancellationToken: ct);

        var typeKh = last.Type == TransactionType.Income ? "ចំណូល" : "ចំណាយ";
        var amtStr = FormatMinor(last.AmountMinor, last.Currency);
        var notePart = string.IsNullOrWhiteSpace(last.Note) ? "" : $" · {last.Note}";
        await txService.DeleteAsync(user.Id, last.Id);
        return await _sender.Client.SendMessage(chatId, $"↩️ បានលុបប្រតិបត្តិការចុងក្រោយ៖ {typeKh} {amtStr}{notePart}", cancellationToken: ct);
    }

    private async Task<Message?> HandleRoastToggleAsync(long chatId, long fromId, CancellationToken ct)
    {
        if (_sender.Client is null) return null;
        using var scope = _scopes.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var user = await db.Users.FirstOrDefaultAsync(u => u.TelegramUserId == fromId, ct);
        if (user is null) return await _sender.Client.SendMessage(chatId, "សូមចុច /start ជាមុនសិន។", cancellationToken: ct);

        user.RoastMode = !user.RoastMode;
        await db.SaveChangesAsync(ct);

        var text = user.RoastMode 
            ? "<b>AI Roast Mode បានបើក!</b>\nAI នឹងតាមដានការចាយវាយរបស់អ្នក ហើយវានឹង Roast អ្នកនៅពេលអ្នកចាយលុយខ្ជះខ្ជាយពេក!" 
            : "🛡️ <b>AI Coach Mode បានបើក!</b>\nAI នឹងជួយណែនាំអ្នកដោយសុភាពរាបសារវិញ។";
            
        return await _sender.Client.SendMessage(chatId, text, Telegram.Bot.Types.Enums.ParseMode.Html, cancellationToken: ct);
    }

    /// <summary>"/help@bot_name arg1 arg2" → ("/help", "arg1 arg2").</summary>
    private static (string cmd, string rest) SplitCommand(string text)
    {
        var spaceIdx = text.IndexOf(' ');
        var head = spaceIdx < 0 ? text : text[..spaceIdx];
        var rest = spaceIdx < 0 ? "" : text[(spaceIdx + 1)..].Trim();
        var atIdx = head.IndexOf('@');
        if (atIdx >= 0) head = head[..atIdx];
        return (head.ToLowerInvariant(), rest);
    }

    /// <summary>Words that mark a message as a QUESTION about the user's money rather
    /// than something to log. Only consulted after the rule-based log parse fails, so
    /// "កាហ្វេ 5000" style logs never reach it.</summary>
    private static readonly string[] QuestionCues =
    {
        "តើ", "ប៉ុន្មាន", "អ្វីខ្លះ", "យ៉ាងម៉េច", "ឬទេ", "ឬអត់", "សល់អី",
        "ចាយអី", "ចាយលើអ្វី", "how much", "how many", "what did", "what's", "when did",
    };

    private static bool LooksLikeQuestion(string text)
        => text.Contains('?')
           || QuestionCues.Any(c => text.Contains(c, StringComparison.OrdinalIgnoreCase));

    /// <summary>Message the user typed that we couldn't route — kept so the «សួរ AI»
    /// button on the fallback reply can forward it to the answer engine.</summary>
    private static readonly ConcurrentDictionary<long, string> _pendingAsk = new();

    private async Task HandleQuickAddAsync(long chatId, long telegramUserId, string text, int userMessageId, CancellationToken ct)
    {
        // Fast path: the rule-based parser handles "កាហ្វេ 5000", "$3.50 lunch" etc.
        var parsed = QuickAddParser.Parse(text);
        if (parsed is not null)
        {
            await HandleParsedQuickAddAsync(chatId, telegramUserId, parsed, userMessageId, ct);
            return;
        }

        // Questions ("ខែនេះចាយប៉ុន្មាន?") go straight to the AI answer engine — the user
        // shouldn't have to know the /ask command exists.
        if (LooksLikeQuestion(text))
        {
            await SendAskAsync(chatId, telegramUserId, text, ct);
            return;
        }

        // Smart fallback: free-form natural language, possibly SEVERAL transactions in
        // one message ("កាហ្វេ 5000 ហើយបាយ 10000") — AI parses them all (Khmer/English).
        using var aiScope = _scopes.CreateScope();
        var ai = aiScope.ServiceProvider.GetRequiredService<IAiService>();
        var db = aiScope.ServiceProvider.GetRequiredService<AppDbContext>();
        var txService = aiScope.ServiceProvider.GetRequiredService<ITransactionService>();

        List<QuickAdd>? items = null;
        if (ai.IsEnabled)
        {
            if (_sender.Client is not null)
                await _sender.Client.SendChatAction(chatId, ChatAction.Typing, cancellationToken: ct);

            string? habits = null;
            var user = await db.Users.FirstOrDefaultAsync(u => u.TelegramUserId == telegramUserId, ct);
            if (user != null)
            {
                habits = await txService.GetUserHabitsContextAsync(user.Id);
            }

            items = await ai.ParseTextMultiAsync(text, habits, ct);
        }

        if (items is not { Count: > 0 })
        {
            if (_sender.Client is not null)
            {
                // Not a log and not an obvious question — offer to ask the AI instead of
                // a dead-end error (callback data can't carry the text, so park it).
                _pendingAsk[chatId] = text;
                var kb = new InlineKeyboardMarkup(new[]
                {
                    new[] { InlineKeyboardButton.WithCallbackData("សួរ AI ជាមួយសារនេះ", "qa_askpend") },
                });
                var errReply = await _sender.Client.SendMessage(chatId,
                    "មិនយល់សារនេះទេ។ កត់ត្រា៖ «កាហ្វេ 5000» ឬចុចប៊ូតុងខាងក្រោម ដើម្បីសួរ AI។",
                    replyMarkup: kb, cancellationToken: ct);
                ScheduleMessagesDeletion(chatId, new List<int> { userMessageId, errReply.MessageId }, 30);
            }
            return;
        }

        foreach (var item in items)
        {
            await HandleParsedQuickAddAsync(chatId, telegramUserId, item, userMessageId, ct);
        }
    }

    /// <summary>The "name price" reply after tapping teach on an unrecognized photo:
    /// saves the pending photo as a Product so future photos of it log instantly.</summary>
    private async Task HandleTeachProductReplyAsync(long chatId, long telegramUserId, PendingTeach teach, string text, CancellationToken ct)
    {
        if (_sender.Client is null) return;

        var parsed = QuickAddParser.Parse(text);
        if (parsed is null || parsed.AmountMinor <= 0 || string.IsNullOrWhiteSpace(parsed.Keyword))
        {
            await _sender.Client.SendMessage(chatId,
                "សូមវាយ ឈ្មោះ និង តម្លៃ ឧ. \"កាហ្វេ 5000\" — ឬ /cancel ដើម្បីបោះបង់។", cancellationToken: ct);
            return;
        }

        using var scope = _scopes.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var productService = scope.ServiceProvider.GetRequiredService<IProductService>();

        var user = await db.Users.FirstOrDefaultAsync(u => u.TelegramUserId == telegramUserId, ct);
        if (user is null)
        {
            _pendingTeach.TryRemove(telegramUserId, out _);
            await _sender.Client.SendMessage(chatId, "សូមចុច /start ជាមុនសិន។", cancellationToken: ct);
            return;
        }

        try
        {
            var created = await productService.CreateAsync(user.Id, new SaveProductDto(
                parsed.Keyword, parsed.AmountMinor, parsed.Currency, null,
                Convert.ToBase64String(teach.ImageBytes)), ct);
            _pendingTeach.TryRemove(telegramUserId, out _);

            var kb = new InlineKeyboardMarkup(new[]
            {
                new[] { InlineKeyboardButton.WithCallbackData("កត់ត្រាចំណាយឥឡូវនេះ", $"prodlog_{created.Id}") }
            });
            await _sender.Client.SendMessage(chatId,
                $"បានរក្សាទុក <b>{created.Name}</b> — {FormatMinor(created.PriceMinor, created.Currency)}\n" +
                "លើកក្រោយ គ្រាន់តែផ្ញើរូបវាមក ខ្ញុំកត់ត្រាឲ្យភ្លាម។ (កែប្រែបានក្នុងកម្មវិធី → ផលិតផល)",
                Telegram.Bot.Types.Enums.ParseMode.Html, replyMarkup: kb, cancellationToken: ct);
        }
        catch (ArgumentException ex)
        {
            _log.LogWarning(ex, "Teach-product create rejected");
            await _sender.Client.SendMessage(chatId,
                "រក្សាទុកមិនបានទេ — សូមព្យាយាមឈ្មោះ/តម្លៃផ្សេង ឬ /cancel។", cancellationToken: ct);
        }
    }

    private async Task HandleParsedQuickAddAsync(long chatId, long telegramUserId, QuickAdd parsed, int userMessageId, CancellationToken ct, byte[]? receiptImage = null)
    {
        using var scope = _scopes.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var txService = scope.ServiceProvider.GetRequiredService<ITransactionService>();

        var user = await db.Users.FirstOrDefaultAsync(u => u.TelegramUserId == telegramUserId, ct);
        if (user is null)
        {
            if (_sender.Client is not null)
            {
                var linkReply = await _sender.Client.SendMessage(chatId,
                    "សូមបើកកម្មវិធី លុយខ្ញុំ ក្នុង Telegram ម្ដងសិន ដើម្បីភ្ជាប់គណនី។", cancellationToken: ct);
                ScheduleMessagesDeletion(chatId, new List<int> { userMessageId, linkReply.MessageId }, 30);
            }
            return;
        }

        // Resolve a category: the user's own keyword→category memory wins, then the
        // AI's pick from the receipt image, then the synonym map (falls back to the
        // raw keyword) over the small category set.
        Category? category = null;
        if (!parsed.IsGoal)
        {
            var categoryMemory = scope.ServiceProvider.GetRequiredService<ICategoryMemoryService>();
            category = await categoryMemory.SuggestAsync(user.Id, parsed.Keyword, parsed.Type);
        }
        if (!parsed.IsGoal && category is null)
        {
            var terms = QuickAddCategoryMatcher.Synonyms(parsed.Keyword);
            if (!string.IsNullOrWhiteSpace(parsed.Category) || terms.Count > 0)
            {
                var cats = await db.Categories
                    .Where(c => (c.UserId == null || c.UserId == user.Id) && c.Type == parsed.Type)
                    .ToListAsync(ct);
                category = CategoryNameMatcher.Match(cats, parsed.Category)
                    ?? cats.FirstOrDefault(c => terms.Any(t =>
                        c.NameKh.Contains(t, StringComparison.OrdinalIgnoreCase) ||
                        (!string.IsNullOrEmpty(c.NameEn) && c.NameEn.Contains(t, StringComparison.OrdinalIgnoreCase)) ||
                        t.Contains(c.NameKh, StringComparison.OrdinalIgnoreCase)));
            }
        }

        var rate = parsed.Currency == "USD" ? _options.UsdToKhrRate : 1m;
        var friendCount = parsed.SharedWith?.Count ?? 0;
        var splitCount = friendCount + 1;
        var perPersonMinor = parsed.AmountMinor / splitCount;
        // The payer absorbs the division remainder so own-share + everyone's debts == the
        // total (integer division must never lose riel).
        var userShareMinor = parsed.AmountMinor - perPersonMinor * friendCount;

        if (parsed.IsGoal)
        {
            // Create a Voice-Driven Goal
            var goalService = scope.ServiceProvider.GetRequiredService<IGoalService>();
            var newGoal = await goalService.CreateAsync(user.Id, new CreateGoalDto(
                parsed.Keyword,
                parsed.AmountMinor,
                parsed.Currency,
                DateTime.UtcNow.AddMonths(1) // default 1 month
            ));

            string goalReply = $"បានកំណត់គោលដៅ: {parsed.Keyword}\n" +
                               $"ទំហំប្រាក់: {parsed.AmountMinor} {parsed.Currency}\n" +
                               $"ឆែកមើលក្នុងកម្មវិធីដើម្បីតាមដាន!";
                               
            if (_sender.Client != null)
            {
                await _sender.Client.SendMessage(chatId, goalReply, cancellationToken: ct);
            }
            return;
        }

        var dto = await txService.CreateAsync(user.Id, new CreateTransactionDto(
            parsed.Type,
            userShareMinor,
            parsed.Currency,
            category?.Id,
            string.IsNullOrWhiteSpace(parsed.Keyword) ? null : parsed.Keyword,
            DateTime.UtcNow,
            rate));

        // Receipt photo (when the entry came from an image) — compressed and stored.
        if (receiptImage is not null)
        {
            var imageService = scope.ServiceProvider.GetRequiredService<ITransactionImageService>();
            await imageService.AttachAsync(user.Id, dto.Id, receiptImage, ct);
        }

        string? splitNote = null;
        if (parsed.SharedWith != null && parsed.SharedWith.Count > 0 && parsed.Type == TransactionType.Expense)
        {
            var personService = scope.ServiceProvider.GetRequiredService<IPersonService>();
            var debtService = scope.ServiceProvider.GetRequiredService<IDebtService>();
            
            var existingPersons = await db.Persons.Where(p => p.UserId == user.Id).ToListAsync(ct);
            var debtMinor = perPersonMinor;
            
            foreach (var name in parsed.SharedWith)
            {
                var person = existingPersons.FirstOrDefault(p => string.Equals(p.Name, name, StringComparison.OrdinalIgnoreCase));
                if (person == null)
                {
                    var pDto = await personService.CreateAsync(user.Id, new CreatePersonDto(name, null, null, null));
                    person = await db.Persons.FindAsync(new object[] { pDto.Id }, ct);
                }
                
                await debtService.CreateAsync(user.Id, new CreateDebtDto(
                    person!.Id,
                    DebtDirection.Receivable,
                    debtMinor,
                    parsed.Currency,
                    DateTime.UtcNow.AddDays(7),
                    $"Split: {parsed.Keyword}"
                ));
            }
            splitNote = $"\n👥 បានបំបែកជំពាក់ជាមួយ {string.Join(", ", parsed.SharedWith)}";
        }

        // Today's running total for this type+currency (includes the entry just made).
        var (dayStart, dayEnd) = FinanceCalendar.DayRangeUtc(DateTime.UtcNow);
        var todayTotal = await db.Transactions
            .Where(t => t.UserId == user.Id && t.Type == parsed.Type && t.Currency == parsed.Currency
                        && t.OccurredAt >= dayStart && t.OccurredAt < dayEnd)
            .SumAsync(t => (long?)t.AmountMinor, ct) ?? 0;

        // Soft daily limit is denominated in KHR, so compare only KHR spending. USD is
        // reported separately and is never silently converted into this threshold.
        if (parsed.Type == TransactionType.Expense)
        {
            var pref = await db.UserPreferences.AsNoTracking()
                .FirstOrDefaultAsync(p => p.UserId == user.Id, ct);
            if (pref?.DailyLimitMinor is { } limit && limit > 0)
            {
                var todayKhr = await db.Transactions
                    .Where(t => t.UserId == user.Id && t.Type == TransactionType.Expense && !t.IsTransfer
                                && t.Currency == "KHR"
                                && t.OccurredAt >= dayStart && t.OccurredAt < dayEnd)
                    .SumAsync(t => (long?)t.AmountMinor, ct) ?? 0;
                if (todayKhr > limit)
                {
                    splitNote = (splitNote ?? "") +
                        $"\n⚠️ លើសដែនកំណត់ថ្ងៃនេះ៖ {FormatMinor(todayKhr, "KHR")} / {FormatMinor(limit, "KHR")}";
                }
            }
        }

        var confirmMsg = await SendQuickAddConfirmAsync(chatId, dto, category?.NameKh, parsed.Keyword, todayTotal, userMessageId, splitNote, ct);
        if (confirmMsg is not null)
        {
            ScheduleMessagesDeletion(chatId, new List<int> { userMessageId, confirmMsg.MessageId }, 60);
        }

        // Proactive AI Coaching
        var ai = scope.ServiceProvider.GetRequiredService<IAiService>();
        if (ai.IsEnabled && user.RoastMode && _sender.Client != null)
        {
            var txDetails = $"Amount: {parsed.AmountMinor} {parsed.Currency}, Keyword: {parsed.Keyword}, Type: {parsed.Type}";
            var coachContext = await txService.GetCoachContextAsync(user.Id);
            var coachComment = await ai.GenerateCoachCommentAsync(txDetails, coachContext, user.RoastMode, ct);
            
            if (!string.IsNullOrWhiteSpace(coachComment))
            {
                var audioBytes = await ai.TextToSpeechAsync(coachComment, ct);
                if (audioBytes != null && audioBytes.Length > 0)
                {
                    using var ms = new MemoryStream(audioBytes);
                    await _sender.Client.SendVoice(chatId, Telegram.Bot.Types.InputFile.FromStream(ms, "voice.ogg"), caption: "" + coachComment, cancellationToken: ct);
                }
                else
                {
                    await _sender.Client.SendMessage(chatId, "" + coachComment, cancellationToken: ct);
                }
            }
        }
    }

    /// <summary>Standard quick-add confirm keyboard: category quick-fixes (expense only),
    /// then Undo / Wallet / Edit-in-app. Shared with the wallet-picker callback so the
    /// keyboard can be restored after choosing a wallet.</summary>
    internal List<IEnumerable<InlineKeyboardButton>> BuildQuickAddKeyboard(long txId, TransactionType type)
    {
        var row1 = new List<InlineKeyboardButton>();
        if (type == TransactionType.Expense)
        {
            row1.Add(InlineKeyboardButton.WithCallbackData("អាហារ", $"qa_cat_{txId}_food"));
            row1.Add(InlineKeyboardButton.WithCallbackData("កាហ្វេ", $"qa_cat_{txId}_coffee"));
            row1.Add(InlineKeyboardButton.WithCallbackData("ធ្វើដំណើរ", $"qa_cat_{txId}_transport"));
            row1.Add(InlineKeyboardButton.WithCallbackData("ទិញឥវ៉ាន់", $"qa_cat_{txId}_shop"));
        }

        var row2 = new List<InlineKeyboardButton>
        {
            InlineKeyboardButton.WithCallbackData("មិនយក", $"qa_undo_{txId}"),
            InlineKeyboardButton.WithCallbackData("កាបូប", $"qa_wallet_{txId}"),
        };
        // URL button (not web_app) — opens the Mini App via the bot's start link and
        // never triggers BUTTON_TYPE_INVALID. Requires the bot username to be set.
        if (!string.IsNullOrWhiteSpace(_options.BotUsername))
        {
            row2.Add(InlineKeyboardButton.WithUrl("កែប្រែ",
                $"https://t.me/{_options.BotUsername}?startapp=edit{txId}"));
        }

        var keyboardRows = new List<IEnumerable<InlineKeyboardButton>>();
        if (row1.Count > 0) keyboardRows.Add(row1);
        keyboardRows.Add(row2);
        return keyboardRows;
    }

    /// <summary>Confirmation message with one-tap Undo + "edit in app" buttons.</summary>

    private async Task<Message?> SendQuickAddConfirmAsync(
        long chatId, TransactionDto dto, string? categoryName, string keyword, long todayTotal, int userMessageId, string? splitNote, CancellationToken ct)
    {
        var typeKh = dto.Type == TransactionType.Income ? "ចំណូល" : "ចំណាយ";
        var sign = dto.Type == TransactionType.Income ? "+" : "";
        string catPart;
        if (!string.IsNullOrWhiteSpace(categoryName))
            catPart = $" · {categoryName}";
        else if (!string.IsNullOrWhiteSpace(keyword))
            catPart = $" · {keyword} (គ្មានប្រភេទ — កំណត់ក្នុងកម្មវិធី)";
        else
            catPart = " (គ្មានប្រភេទ)";

        var text =
            $"{typeKh} {sign}{FormatMinor(dto.Amount.AmountMinor, dto.Amount.Currency)}{catPart}\n" +
            $"{typeKh}ថ្ងៃនេះ៖ {FormatMinor(todayTotal, dto.Amount.Currency)}";
            
        if (!string.IsNullOrEmpty(splitNote))
        {
            text += splitNote;
        }

        if (_sender.Client is null)
        {
            return null;
        }

        var keyboardRows = BuildQuickAddKeyboard(dto.Id, dto.Type);

        try
        {
            var replyParams = new ReplyParameters { MessageId = userMessageId };
            return await _sender.Client.SendMessage(chatId, text,
                replyParameters: replyParams,
                replyMarkup: new InlineKeyboardMarkup(keyboardRows), cancellationToken: ct);
        }
        catch (Exception ex)
        {
            _log.LogWarning(ex, "quick-add confirm with buttons failed; sending plain text.");
            try
            {
                return await _sender.Client.SendMessage(chatId, text, cancellationToken: ct);
            }
            catch
            {
                return null;
            }
        }
    }

    private async Task HandleInlineQueryAsync(ITelegramBotClient bot, InlineQuery iq, CancellationToken ct)
    {
        var text = iq.Query.Trim();
        if (string.IsNullOrWhiteSpace(text)) return;

        var parts = text.Split(' ', StringSplitOptions.RemoveEmptyEntries);
        if (parts.Length != 2) return;

        if (!long.TryParse(parts[0], out var totalAmount) || totalAmount <= 0) return;
        if (!int.TryParse(parts[1], out var splitCount) || splitCount <= 1) return;

        var splitAmount = totalAmount / splitCount;
        var formattedTotal = FormatMinor(totalAmount, "KHR");
        var formattedSplit = FormatMinor(splitAmount, "KHR");

        var contentText = $"<b>បំបែកវិក្កយបត្រ (Bill Split)</b>\n\nសរុប៖ {formattedTotal}\nបំបែកជា៖ {splitCount} នាក់\n\n<b>ម្នាក់ត្រូវចេញ៖ {formattedSplit}</b>";

        var result = new Telegram.Bot.Types.InlineQueryResults.InlineQueryResultArticle(
            id: Guid.NewGuid().ToString(),
            title: $"បំបែក {formattedTotal} ជា {splitCount} នាក់",
            inputMessageContent: new Telegram.Bot.Types.InlineQueryResults.InputTextMessageContent(contentText) { ParseMode = ParseMode.Html }
        )
        {
            Description = $"ម្នាក់ត្រូវចេញ: {formattedSplit}"
        };

        await bot.AnswerInlineQuery(iq.Id, new[] { result }, cacheTime: 0, cancellationToken: ct);
    }

    // ---- Helpers ---------------------------------------------------------

    private async Task<Message?> SendTextWithAppButtonAsync(long chatId, string text, CancellationToken ct)
        => await SendWithAppButtonAsync(chatId, text, null, ct);

    /// <summary>Same as <see cref="SendTextWithAppButtonAsync"/> but renders the body as HTML.</summary>
    private async Task<Message?> SendHtmlWithAppButtonAsync(long chatId, string text, CancellationToken ct)
        => await SendWithAppButtonAsync(chatId, text, Telegram.Bot.Types.Enums.ParseMode.Html, ct);

    private async Task<Message?> SendWithAppButtonAsync(long chatId, string text, Telegram.Bot.Types.Enums.ParseMode? parseMode, CancellationToken ct)
    {
        if (_sender.Client is null) return null;

        var miniAppUrl = _options.MiniAppUrl;
        if (string.IsNullOrWhiteSpace(miniAppUrl))
        {
            var username = _options.BotUsername;
            if (string.IsNullOrWhiteSpace(username))
            {
                return await _sender.Client.SendMessage(chatId, text, parseMode: parseMode ?? Telegram.Bot.Types.Enums.ParseMode.None, cancellationToken: ct);
            }

            try
            {
                var markup = new InlineKeyboardMarkup(new[]
                {
                    new[] { InlineKeyboardButton.WithUrl("បើកកម្មវិធី លុយខ្ញុំ", $"https://t.me/{username}?startapp") }
                });
                return await _sender.Client.SendMessage(chatId, text, parseMode: parseMode ?? Telegram.Bot.Types.Enums.ParseMode.None, replyMarkup: markup, cancellationToken: ct);
            }
            catch (Exception ex)
            {
                _log.LogWarning(ex, "SendTextWithAppButton failed; falling back to plain text.");
                return await _sender.Client.SendMessage(chatId, text, cancellationToken: ct);
            }
        }

        try
        {
            var bustedUrl = miniAppUrl.Contains('?')
                ? $"{miniAppUrl}&tg_cb={DateTimeOffset.UtcNow.ToUnixTimeMilliseconds()}"
                : $"{miniAppUrl}?tg_cb={DateTimeOffset.UtcNow.ToUnixTimeMilliseconds()}";

            var markup = new InlineKeyboardMarkup(new[]
            {
                new[] { InlineKeyboardButton.WithWebApp("បើកកម្មវិធី លុយខ្ញុំ", new WebAppInfo { Url = bustedUrl }) }
            });
            return await _sender.Client.SendMessage(chatId, text, parseMode: parseMode ?? Telegram.Bot.Types.Enums.ParseMode.None, replyMarkup: markup, cancellationToken: ct);
        }
        catch (Exception ex)
        {
            _log.LogWarning(ex, "SendTextWithAppButton WithWebApp failed; falling back to plain text.");
            return await _sender.Client.SendMessage(chatId, text, cancellationToken: ct);
        }
    }

    private void ScheduleMessagesDeletion(long chatId, IEnumerable<int> messageIds, int delaySeconds)
    {
        if (!_options.AutoDeleteMessages) return;

        var ids = messageIds.Where(id => id > 0).Distinct().ToArray();
        if (ids.Length == 0) return;

        _ = Task.Run(async () =>
        {
            try
            {
                await Task.Delay(TimeSpan.FromSeconds(delaySeconds));
                if (_sender.Client is not null)
                {
                    try { await _sender.Client.DeleteMessages(chatId, ids); }
                    catch (Exception ex) { _log.LogDebug(ex, "Automatic message cleanup failed for chat {ChatId}", chatId); }
                }
            }
            catch
            {
                // Ignore exceptions (e.g. if messages were already deleted)
            }
        });
    }

    /// <summary>Pretty-print minor units: KHR = whole riel, USD = cents/100.</summary>
    private static string FormatMinor(long minor, string currency)
    {
        if (string.Equals(currency, "USD", StringComparison.OrdinalIgnoreCase))
            return $"${(minor / 100m).ToString("N2", CultureInfo.InvariantCulture)}";
        return $"{minor.ToString("N0", CultureInfo.InvariantCulture)}៛";
    }
}



