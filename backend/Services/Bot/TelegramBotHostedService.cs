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
public class TelegramBotHostedService : BackgroundService
{
    private readonly ITelegramSender _sender;
    private readonly IServiceScopeFactory _scopes;
    private readonly TelegramOptions _options;
    private readonly ILogger<TelegramBotHostedService> _log;

    // Debtors who tapped "សងមួយផ្នែក" — their next text message is the partial amount.
    // Keyed by the debtor's Telegram user id. In-memory (single bot instance).
    private static readonly System.Collections.Concurrent.ConcurrentDictionary<long, long> _pendingPartial = new();

    public TelegramBotHostedService(
        ITelegramSender sender,
        IServiceScopeFactory scopes,
        IOptions<TelegramOptions> options,
        ILogger<TelegramBotHostedService> log)
    {
        _sender = sender;
        _scopes = scopes;
        _options = options.Value;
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
            await _sender.Client.SetMyCommands(new BotCommand[]
            {
                new() { Command = "start",   Description = "ចាប់ផ្ដើម / Welcome" },
                new() { Command = "app",     Description = "បើកកម្មវិធី លុយខ្ញុំ" },
                new() { Command = "balance", Description = "សមតុល្យខែនេះ" },
                new() { Command = "report",  Description = "របាយការណ៍ហិរញ្ញវត្ថុ (Net worth · AR/AP)" },
                new() { Command = "today",   Description = "ប្រតិបត្តិការថ្ងៃនេះ" },
                new() { Command = "debts",   Description = "បំណុលគេជំពាក់ខ្ញុំ" },
                new() { Command = "help",    Description = "ជំនួយ" },
            }, cancellationToken: stoppingToken);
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

    private async Task HandleUpdateAsync(ITelegramBotClient bot, Update update, CancellationToken ct)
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
                var file = await _sender.Client.GetFile(msg.Voice.FileId, ct);
                using var ms = new MemoryStream();
                await _sender.Client.DownloadFile(file.FilePath!, ms, ct);
                var audioBytes = ms.ToArray();

                using var scope = _scopes.CreateScope();
                var ai = scope.ServiceProvider.GetRequiredService<IAiService>();
                
                // Show typing indicator
                await _sender.Client.SendChatAction(msg.Chat.Id, ChatAction.Typing, cancellationToken: ct);
                
                var parsed = await ai.TranscribeAndParseAsync(audioBytes, "voice.ogg", ct);
                if (parsed is null)
                {
                    var errReply = await _sender.Client.SendMessage(msg.Chat.Id, "សុំទោស ខ្ញុំស្តាប់មិនបានច្បាស់ទេ។", cancellationToken: ct);
                    ScheduleMessagesDeletion(msg.Chat.Id, new List<int> { msg.MessageId, errReply.MessageId }, 15);
                    return;
                }
                
                await HandleParsedQuickAddAsync(msg.Chat.Id, fromId, parsed, msg.MessageId, ct);
            }
            catch (Exception ex)
            {
                _log.LogError(ex, "Failed to process voice message");
            }
            return;
        }

        // Photo Message handling (Receipt OCR)
        if (msg.Photo is not null && msg.Photo.Length > 0)
        {
            if (_sender.Client is null) return;
            try
            {
                var photo = msg.Photo.Last();
                var file = await _sender.Client.GetFile(photo.FileId, ct);
                using var ms = new MemoryStream();
                await _sender.Client.DownloadFile(file.FilePath!, ms, ct);
                var imageBytes = ms.ToArray();
                var base64Image = Convert.ToBase64String(imageBytes);

                using var scope = _scopes.CreateScope();
                var ai = scope.ServiceProvider.GetRequiredService<IAiService>();
                
                // Show typing indicator
                await _sender.Client.SendChatAction(msg.Chat.Id, ChatAction.Typing, cancellationToken: ct);
                
                var parsed = await ai.ParseReceiptAsync(base64Image, ct);
                if (parsed is null)
                {
                    var errReply = await _sender.Client.SendMessage(msg.Chat.Id, "សុំទោស ខ្ញុំមើលវិក្កយបត្រនេះមិនយល់ទេ។", cancellationToken: ct);
                    ScheduleMessagesDeletion(msg.Chat.Id, new List<int> { msg.MessageId, errReply.MessageId }, 15);
                    return;
                }
                
                await HandleParsedQuickAddAsync(msg.Chat.Id, fromId, parsed, msg.MessageId, ct);
            }
            catch (Exception ex)
            {
                _log.LogError(ex, "Failed to process photo message");
            }
            return;
        }

        var text = msg.Text?.Trim();
        if (string.IsNullOrWhiteSpace(text)) return;

        // A debtor typing the amount after tapping "សងមួយផ្នែក" (partial payment).
        if (!text.StartsWith('/') && _pendingPartial.TryGetValue(fromId, out var pendingPartialDebtId))
        {
            try { await HandlePartialAmountReplyAsync(msg.Chat.Id, fromId, pendingPartialDebtId, text, ct); }
            catch (Exception ex) { _log.LogError(ex, "Partial-amount reply handling failed"); }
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
                    case "/debts":
                        // Sends one message per debt with inline actions — handled fully here.
                        await SendDebtsAsync(msg.Chat.Id, fromId, ct);
                        return;
                    case "/collect":
                        await SendCollectAsync(msg.Chat.Id, fromId, ct);
                        return;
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
                    var delay = cmd == "/start" && rest.StartsWith("debt_") ? 300 : 60;
                    ScheduleMessagesDeletion(msg.Chat.Id, new List<int> { msg.MessageId, response.MessageId }, delay);
                }
                return;
            }

            // Free text → quick-add parser
            await HandleQuickAddAsync(msg.Chat.Id, fromId, text, msg.MessageId, ct);
        }
        catch (Exception ex)
        {
            _log.LogError(ex, "Bot update handling failed");
        }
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
            ? "🔥 <b>AI Roast Mode បានបើក!</b>\nAI នឹងតាមដានការចាយវាយរបស់អ្នក ហើយវានឹង Roast អ្នកនៅពេលអ្នកចាយលុយខ្ជះខ្ជាយពេក!" 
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

    // ---- Command handlers ------------------------------------------------

    private async Task<Message?> HandleStartAsync(long chatId, long fromId, string payload, CancellationToken ct)
    {
        payload = payload.Trim();
        if (payload.StartsWith("debt_") && long.TryParse(payload[5..], out var debtId))
        {
            // The debtor just opened the owner's share link — remember their Telegram id
            // on the Person so future automated reminders DM them directly (auto-collect).
            await TryLinkDebtorAsync(debtId, fromId, ct);
            return await SendKhqrForDebtAsync(chatId, debtId, ct);
        }

        var welcome =
            "សួស្ដី! នេះជា bot របស់ លុយខ្ញុំ។\n\n" +
            "កត់ត្រារហ័សដោយផ្ញើសារ៖\n" +
            "• \"កាហ្វេ 5000\" — ចំណាយ\n" +
            "• \"+50000 ប្រាក់ខែ\" — ចំណូល (ដាក់ + ពីមុខ)\n" +
            "• \"$3.50 អាហារ\" — ប្រាក់ដុល្លារ (ដាក់ $)\n" +
            "• និយាយធម្មតាក៏បាន (AI យល់) ឧ. \"ម្សិលមិញទិញសៀវភៅ ៣ម៉ឺន\"\n" +
            "• ផ្ញើ 🎤 សារសំឡេង ឬ 📷 រូបវិក្កយបត្រ ក៏បាន\n\n" +
            "• /app — បើកកម្មវិធី\n" +
            "• /balance — សមតុល្យខែនេះ\n" +
            "• /today — ប្រតិបត្តិការថ្ងៃនេះ\n" +
            "• /debts — បំណុលគេជំពាក់ខ្ញុំ\n" +
            "• /help — ជំនួយ";
        return await SendTextWithAppButtonAsync(chatId, welcome, ct);
    }

    /// <summary>
    /// Links a debtor's Telegram id onto the Person the first time they open the
    /// owner's "debt_{id}" share link, so the daily reminder job can DM them directly.
    /// Never overwrites an existing link and never links the owner to their own contact.
    /// </summary>
    private async Task TryLinkDebtorAsync(long debtId, long openerTelegramId, CancellationToken ct)
    {
        try
        {
            using var scope = _scopes.CreateScope();
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var debt = await db.Debts
                .Include(d => d.Person)
                .Include(d => d.User)
                .FirstOrDefaultAsync(d => d.Id == debtId, ct);
            if (debt is null) return;
            if (debt.User.TelegramUserId == openerTelegramId) return;   // opener is the owner
            if (debt.Person.TelegramUserId is not null) return;         // already linked

            debt.Person.TelegramUserId = openerTelegramId;
            await db.SaveChangesAsync(ct);
            _log.LogInformation("Linked debtor person {PersonId} to telegram {Tg} via debt {DebtId} deep link",
                debt.Person.Id, openerTelegramId, debtId);
        }
        catch (Exception ex)
        {
            _log.LogWarning(ex, "Auto-link debtor failed for debt {DebtId}", debtId);
        }
    }

    private Task<Message?> SendHelpAsync(long chatId, CancellationToken ct)
    {
        var help =
            "ពាក្យបញ្ជា:\n" +
            "/start — ចាប់ផ្ដើម\n" +
            "/app — បើកកម្មវិធី លុយខ្ញុំ\n" +
            "/balance — សមតុល្យខែនេះ\n" +
            "/report — របាយការណ៍ហិរញ្ញវត្ថុ (ទ្រព្យសុទ្ធ · AR/AP · P&L)\n" +
            "/today — ប្រតិបត្តិការថ្ងៃនេះ\n" +
            "/debts — បំណុលគេជំពាក់ខ្ញុំ (រំលឹក · KHQR · សងហើយ)\n" +
            "/collect — រំលឹកអ្នកជំពាក់ហួសកំណត់ទាំងអស់ម្ដង\n" +
            "/export — ទាញយកទិន្នន័យ (Excel/CSV)\n" +
            "/help — ជំនួយនេះ\n\n" +
            "កត់ត្រារហ័ស (ផ្ញើសារធម្មតា)៖\n" +
            "• \"អាហារ 6500\" — ចំណាយ\n" +
            "• \"+50000 ប្រាក់ខែ\" — ចំណូល (+ ពីមុខ)\n" +
            "• \"$3.50 lunch\" — ដុល្លារ ($)\n" +
            "• និយាយធម្មតា (ខ្មែរ/English) AI យល់ ឧ. \"spent 20 bucks on lunch\"\n" +
            "• ផ្ញើ 🎤 សារសំឡេង ឬ 📷 រូបវិក្កយបត្រ ➜ AI កត់ត្រាឲ្យ\n" +
            "បន្ទាប់មកអាចចុច មិនយក ដើម្បីលុបវិញ។";
        return SendTextWithAppButtonAsync(chatId, help, ct);
    }

    private async Task<Message?> SendAppAsync(long chatId, CancellationToken ct)
    {
        return await SendTextWithAppButtonAsync(chatId, "ចុចខាងក្រោមដើម្បីបើកកម្មវិធី លុយខ្ញុំ៖", ct);
    }

    private async Task<Message?> SendBalanceAsync(long chatId, long telegramUserId, CancellationToken ct)
    {
        if (_sender.Client is null) return null;
        using var scope = _scopes.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var user = await db.Users.FirstOrDefaultAsync(u => u.TelegramUserId == telegramUserId, ct);
        if (user is null)
        {
            return await _sender.Client.SendMessage(chatId, "សូមបើកកម្មវិធី លុយខ្ញុំ ម្ដងសិន ដើម្បីភ្ជាប់គណនី។", cancellationToken: ct);
        }

        var now = DateTime.UtcNow;
        var monthStart = new DateTime(now.Year, now.Month, 1, 0, 0, 0, DateTimeKind.Utc);
        var nextMonth = monthStart.AddMonths(1);

        var rows = await db.Transactions
            .Where(t => t.UserId == user.Id && t.OccurredAt >= monthStart && t.OccurredAt < nextMonth)
            .GroupBy(t => new { t.Currency, t.Type })
            .Select(g => new { g.Key.Currency, g.Key.Type, Sum = g.Sum(t => t.AmountMinor) })
            .ToListAsync(ct);

        if (rows.Count == 0)
        {
            return await _sender.Client.SendMessage(chatId, $"ខែ {now:yyyy-MM}: គ្មានប្រតិបត្តិការនៅឡើយទេ។", cancellationToken: ct);
        }

        var lines = new List<string> { $"សមតុល្យខែ {now:yyyy-MM}" };
        foreach (var cur in rows.Select(r => r.Currency).Distinct())
        {
            var inc = rows.FirstOrDefault(r => r.Currency == cur && r.Type == TransactionType.Income)?.Sum ?? 0;
            var exp = rows.FirstOrDefault(r => r.Currency == cur && r.Type == TransactionType.Expense)?.Sum ?? 0;
            lines.Add($"\n{cur}");
            lines.Add($"  ចំណូល: {FormatMinor(inc, cur)}");
            lines.Add($"  ចំណាយ: {FormatMinor(exp, cur)}");
            lines.Add($"  សមតុល្យ: {FormatMinor(inc - exp, cur)}");
        }
        return await SendTextWithAppButtonAsync(chatId, string.Join('\n', lines), ct);
    }

    /// <summary>Accountant-style snapshot: net worth (cash + AR − AP), receivables/payables with overdue, and this month's P&amp;L — per currency.</summary>
    private async Task<Message?> SendReportAsync(long chatId, long telegramUserId, CancellationToken ct)
    {
        if (_sender.Client is null) return null;
        using var scope = _scopes.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var user = await db.Users.FirstOrDefaultAsync(u => u.TelegramUserId == telegramUserId, ct);
        if (user is null)
            return await _sender.Client.SendMessage(chatId, "សូមបើកកម្មវិធី លុយខ្ញុំ ម្ដងសិន ដើម្បីភ្ជាប់គណនី។", cancellationToken: ct);

        var now = DateTime.UtcNow;
        var monthStart = new DateTime(now.Year, now.Month, 1, 0, 0, 0, DateTimeKind.Utc);

        var txs = await db.Transactions.Where(t => t.UserId == user.Id)
            .Select(t => new { t.Type, t.Currency, t.AmountMinor, t.OccurredAt }).ToListAsync(ct);
        var debts = await db.Debts.Include(d => d.Payments)
            .Where(d => d.UserId == user.Id && d.Status != DebtStatus.Cancelled).ToListAsync(ct);

        var currencies = new SortedSet<string>(StringComparer.Ordinal);
        foreach (var t in txs) currencies.Add(t.Currency);
        foreach (var d in debts) currencies.Add(d.Currency);
        if (currencies.Count == 0) currencies.Add("KHR");

        var lines = new List<string> { $"របាយការណ៍ហិរញ្ញវត្ថុ ({now:yyyy-MM-dd})" };
        foreach (var cur in currencies)
        {
            var income = txs.Where(t => t.Currency == cur && t.Type == TransactionType.Income).Sum(t => t.AmountMinor);
            var expense = txs.Where(t => t.Currency == cur && t.Type == TransactionType.Expense).Sum(t => t.AmountMinor);
            var monthInc = txs.Where(t => t.Currency == cur && t.Type == TransactionType.Income && t.OccurredAt >= monthStart).Sum(t => t.AmountMinor);
            var monthExp = txs.Where(t => t.Currency == cur && t.Type == TransactionType.Expense && t.OccurredAt >= monthStart).Sum(t => t.AmountMinor);
            var cash = income - expense;

            long receivable = 0, payable = 0, arOverdue = 0, apOverdue = 0;
            foreach (var d in debts.Where(d => d.Currency == cur))
            {
                var approved = d.Payments.Where(p => p.VerificationStatus == PaymentVerificationStatus.Approved).Sum(p => p.AmountMinor);
                var remaining = Math.Max(0, d.PrincipalMinor - approved);
                if (remaining <= 0 || d.Status == DebtStatus.Paid) continue;
                var overdue = d.DueDate is { } due && due.Date < now.Date;
                if (d.Direction == DebtDirection.Receivable) { receivable += remaining; if (overdue) arOverdue += remaining; }
                else { payable += remaining; if (overdue) apOverdue += remaining; }
            }

            lines.Add($"\n— {cur} —");
            lines.Add($"ទ្រព្យសម្បត្តិសុទ្ធ (Net worth): {FormatMinor(cash + receivable - payable, cur)}");
            lines.Add($"  សាច់ប្រាក់: {FormatMinor(cash, cur)}");
            lines.Add($"  គេជំពាក់ខ្ញុំ (AR): {FormatMinor(receivable, cur)}" + (arOverdue > 0 ? $" (ហួសកំណត់ {FormatMinor(arOverdue, cur)})" : ""));
            lines.Add($"  ខ្ញុំជំពាក់គេ (AP): {FormatMinor(payable, cur)}" + (apOverdue > 0 ? $" (ហួសកំណត់ {FormatMinor(apOverdue, cur)})" : ""));
            lines.Add($"ខែនេះ៖ ចំណូល {FormatMinor(monthInc, cur)} · ចំណាយ {FormatMinor(monthExp, cur)} · សុទ្ធ {FormatMinor(monthInc - monthExp, cur)}");
        }

        return await SendTextWithAppButtonAsync(chatId, string.Join('\n', lines), ct);
    }

    private async Task<Message?> SendTodayAsync(long chatId, long telegramUserId, CancellationToken ct)
    {
        if (_sender.Client is null) return null;
        using var scope = _scopes.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var user = await db.Users.FirstOrDefaultAsync(u => u.TelegramUserId == telegramUserId, ct);
        if (user is null)
        {
            return await _sender.Client.SendMessage(chatId, "សូមបើកកម្មវិធី លុយខ្ញុំ ម្ដងសិន ដើម្បីភ្ជាប់គណនី។", cancellationToken: ct);
        }

        var dayStart = DateTime.UtcNow.Date;
        var dayEnd = dayStart.AddDays(1);

        var txs = await db.Transactions
            .Include(t => t.Category)
            .Where(t => t.UserId == user.Id && t.OccurredAt >= dayStart && t.OccurredAt < dayEnd)
            .OrderByDescending(t => t.OccurredAt)
            .Take(10)
            .ToListAsync(ct);

        if (txs.Count == 0)
        {
            return await _sender.Client.SendMessage(chatId, "ថ្ងៃនេះ: គ្មានប្រតិបត្តិការនៅឡើយទេ។", cancellationToken: ct);
        }

        var lines = new List<string> { $"ប្រតិបត្តិការថ្ងៃនេះ ({txs.Count}):" };
        foreach (var t in txs)
        {
            var sign = t.Type == TransactionType.Income ? "+" : "−";
            var name = t.Category?.NameKh ?? (t.Type == TransactionType.Income ? "ចំណូល" : "ចំណាយ");
            var note = string.IsNullOrWhiteSpace(t.Note) ? "" : $" — {t.Note}";
            lines.Add($"{sign}{FormatMinor(t.AmountMinor, t.Currency)} · {name}{note}");
        }
        return await SendTextWithAppButtonAsync(chatId, string.Join('\n', lines), ct);
    }

    /// <summary>Lists open receivables with inline Remind · KHQR · Settle buttons.</summary>
    private async Task SendDebtsAsync(long chatId, long telegramUserId, CancellationToken ct)
    {
        if (_sender.Client is null) return;
        using var scope = _scopes.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var debtService = scope.ServiceProvider.GetRequiredService<IDebtService>();

        var user = await db.Users.FirstOrDefaultAsync(u => u.TelegramUserId == telegramUserId, ct);
        if (user is null)
        {
            await _sender.Client.SendMessage(chatId, "សូមបើកកម្មវិធី លុយខ្ញុំ ម្ដងសិន ដើម្បីភ្ជាប់គណនី។", cancellationToken: ct);
            return;
        }

        var debts = await debtService.ListAsync(user.Id, DebtDirection.Receivable, null);
        var open = debts.Where(d => d.Status != DebtStatus.Paid && d.Remaining.AmountMinor > 0).Take(10).ToList();

        if (open.Count == 0)
        {
            await _sender.Client.SendMessage(chatId, "គ្មានបំណុលត្រូវទារទេ។ 🎉", cancellationToken: ct);
            return;
        }

        var totals = open.GroupBy(d => d.Remaining.Currency)
            .Select(g => FormatMinor(g.Sum(d => d.Remaining.AmountMinor), g.Key));
        await _sender.Client.SendMessage(chatId, $"គេជំពាក់អ្នកសរុប៖ {string.Join(" · ", totals)}", cancellationToken: ct);

        foreach (var d in open)
        {
            var due = d.DueDate is { } dd ? $"\nផុតកំណត់៖ {dd:yyyy-MM-dd}" : "";
            var text = $"{d.PersonName} ជំពាក់ {FormatMinor(d.Remaining.AmountMinor, d.Remaining.Currency)}{due}";
            var kb = new InlineKeyboardMarkup(new[]
            {
                new[]
                {
                    InlineKeyboardButton.WithCallbackData("រំលឹក", $"debt_remind_{d.Id}"),
                    InlineKeyboardButton.WithCallbackData("KHQR", $"debt_khqr_{d.Id}"),
                    InlineKeyboardButton.WithCallbackData("សងហើយ", $"debt_settle_{d.Id}"),
                }
            });
            await _sender.Client.SendMessage(chatId, text, replyMarkup: kb, cancellationToken: ct);
        }
    }

    /// <summary>Reminds every overdue receivable at once: DMs linked debtors, lists share links for the rest.</summary>
    private async Task SendCollectAsync(long chatId, long telegramUserId, CancellationToken ct)
    {
        if (_sender.Client is null) return;
        using var scope = _scopes.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var debtService = scope.ServiceProvider.GetRequiredService<IDebtService>();
        var reminder = scope.ServiceProvider.GetRequiredService<Services.Bot.IDebtReminderService>();

        var user = await db.Users.FirstOrDefaultAsync(u => u.TelegramUserId == telegramUserId, ct);
        if (user is null)
        {
            await _sender.Client.SendMessage(chatId, "សូមបើកកម្មវិធី លុយខ្ញុំ ម្ដងសិន ដើម្បីភ្ជាប់គណនី។", cancellationToken: ct);
            return;
        }

        var now = DateTime.UtcNow;
        var debts = await debtService.ListAsync(user.Id, DebtDirection.Receivable, null);
        var unpaid = debts.Where(d => d.Status != DebtStatus.Paid && d.Remaining.AmountMinor > 0).ToList();
        if (unpaid.Count == 0)
        {
            await _sender.Client.SendMessage(chatId, "គ្មានបំណុលដែលត្រូវទារទេ។ 🎉", cancellationToken: ct);
            return;
        }

        var dmCount = 0;
        var shareLines = new List<string>();
        foreach (var d in unpaid)
        {
            try
            {
                var r = await reminder.RemindAsync(user.Id, d.Id, manual: true);
                if (r.Channel == Services.Bot.ReminderChannel.DebtorTelegram) dmCount++;
                else if (r.Channel == Services.Bot.ReminderChannel.OwnerShare && !string.IsNullOrWhiteSpace(r.ShareUrl))
                    shareLines.Add($"• {d.PersonName} ({FormatMinor(d.Remaining.AmountMinor, d.Remaining.Currency)})៖ {r.ShareUrl}");
                
                // Add a small delay to avoid Telegram flood limits
                await Task.Delay(1000, ct);
            }
            catch (Exception ex) { _log.LogWarning(ex, "Collect reminder failed for debt {DebtId}", d.Id); }
        }

        var lines = new List<string>
        {
            $"បានដំណើរការបំណុលសរុប {unpaid.Count} ករណី៖",
            $"• ផ្ញើរំលឹកដោយផ្ទាល់ទៅ {dmCount} នាក់",
        };
        if (shareLines.Count > 0)
        {
            lines.Add($"• មិនទាន់ភ្ជាប់ {shareLines.Count} នាក់ — ផ្ញើតំណខាងក្រោមដោយខ្លួនឯង៖");
            lines.AddRange(shareLines);
        }
        await _sender.Client.SendMessage(chatId, string.Join("\n", lines), cancellationToken: ct);
    }

    private async Task<Message?> SendExportAsync(long chatId, long telegramUserId, CancellationToken ct)
    {
        if (_sender.Client is null) return null;
        using var scope = _scopes.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var user = await db.Users.FirstOrDefaultAsync(u => u.TelegramUserId == telegramUserId, ct);
        if (user is null) return await _sender.Client.SendMessage(chatId, "សូមបើកកម្មវិធី លុយខ្ញុំ ម្ដងសិន ដើម្បីភ្ជាប់គណនី។", cancellationToken: ct);

        var now = DateTime.UtcNow;
        var monthStart = new DateTime(now.Year, now.Month, 1, 0, 0, 0, DateTimeKind.Utc);
        
        var txs = await db.Transactions
            .Include(t => t.Category)
            .Where(t => t.UserId == user.Id && t.OccurredAt >= monthStart)
            .OrderBy(t => t.OccurredAt)
            .ToListAsync(ct);

        if (txs.Count == 0) return await _sender.Client.SendMessage(chatId, $"ខែ {now:yyyy-MM} មិនមានប្រតិបត្តិការសម្រាប់ Export ទេ។", cancellationToken: ct);

        var sb = new System.Text.StringBuilder();
        sb.AppendLine("Date,Type,Category,Amount,Currency,Note");
        foreach (var t in txs)
        {
            var date = t.OccurredAt.ToString("yyyy-MM-dd HH:mm");
            var type = t.Type == TransactionType.Income ? "Income" : "Expense";
            var cat = $"\"{t.Category?.NameKh ?? ""}\"";
            var amount = t.Currency == "USD" ? (t.AmountMinor / 100m).ToString(CultureInfo.InvariantCulture) : t.AmountMinor.ToString();
            var note = $"\"{t.Note?.Replace("\"", "\"\"") ?? ""}\"";
            sb.AppendLine($"{date},{type},{cat},{amount},{t.Currency},{note}");
        }

        var bytes = System.Text.Encoding.UTF8.GetBytes(sb.ToString());
        using var ms = new MemoryStream(bytes);
        
        return await _sender.Client.SendDocument(
            chatId: chatId,
            document: Telegram.Bot.Types.InputFile.FromStream(ms, $"LuyKnhom_{now:yyyy-MM}.csv"),
            caption: $"📊 ទិន្នន័យខែ {now:yyyy-MM} របស់អ្នករួចរាល់ហើយ។",
            cancellationToken: ct
        );
    }

    private async Task<Message?> SendKhqrForDebtAsync(long chatId, long debtId, CancellationToken ct)
    {
        if (_sender.Client is null) return null;
        using var scope = _scopes.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var khqr = scope.ServiceProvider.GetRequiredService<IKhqrService>();

        var debt = await db.Debts.Include(d => d.Person)
            .FirstOrDefaultAsync(d => d.Id == debtId, ct);
        if (debt is null)
        {
            return await _sender.Client.SendMessage(chatId, "រកមិនឃើញបំណុលនេះទេ។", cancellationToken: ct);
        }

        try
        {
            var result = await khqr.GenerateForDebtAsync(debt.UserId, debt.Id);
            var png = Convert.FromBase64String(result.PngBase64);
            using var ms = new MemoryStream(png);
            return await _sender.Client.SendPhoto(chatId, Telegram.Bot.Types.InputFile.FromStream(ms, "khqr.png"),
                $"សូមជួយសង {FormatMinor(result.Amount.AmountMinor, result.Amount.Currency)} តាម KHQR។", cancellationToken: ct);
        }
        catch (Exception ex)
        {
            _log.LogWarning(ex, "KHQR for /start debt failed");
            return await _sender.Client.SendMessage(chatId,
                "មិនអាចបង្កើត KHQR បានទេ (ម្ចាស់បំណុលមិនទាន់កំណត់គណនី Bakong)។", cancellationToken: ct);
        }
    }

    private async Task HandleQuickAddAsync(long chatId, long telegramUserId, string text, int userMessageId, CancellationToken ct)
    {
        // Fast path: the rule-based parser handles "កាហ្វេ 5000", "$3.50 lunch" etc.
        var parsed = QuickAddParser.Parse(text);

        // Smart fallback: free-form natural language ("ម្សិលមិញទិញសៀវភៅ ៣ម៉ឺន",
        // "spent 20 bucks on lunch with Dara") goes to the AI parser (Khmer/English only).
        if (parsed is null)
        {
            using var aiScope = _scopes.CreateScope();
            var ai = aiScope.ServiceProvider.GetRequiredService<IAiService>();
            if (ai.IsEnabled)
            {
                if (_sender.Client is not null)
                    await _sender.Client.SendChatAction(chatId, ChatAction.Typing, cancellationToken: ct);
                parsed = await ai.ParseTextAsync(text, ct);
            }
        }

        if (parsed is null)
        {
            if (_sender.Client is not null)
            {
                var errReply = await _sender.Client.SendMessage(chatId,
                    "សូមសរសេរ ឧ. \"កាហ្វេ 5000\" ឬប្រើ /help។", cancellationToken: ct);
                ScheduleMessagesDeletion(chatId, new List<int> { userMessageId, errReply.MessageId }, 15);
            }
            return;
        }
        await HandleParsedQuickAddAsync(chatId, telegramUserId, parsed, userMessageId, ct);
    }

    private async Task HandleParsedQuickAddAsync(long chatId, long telegramUserId, QuickAdd parsed, int userMessageId, CancellationToken ct)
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

        // Resolve a category for the detected type using the synonym map (falls back
        // to the raw keyword). Matching is done in memory over the small category set.
        Category? category = null;
        var terms = QuickAddCategoryMatcher.Synonyms(parsed.Keyword);
        if (terms.Count > 0)
        {
            var cats = await db.Categories
                .Where(c => (c.UserId == null || c.UserId == user.Id) && c.Type == parsed.Type)
                .ToListAsync(ct);
            category = cats.FirstOrDefault(c => terms.Any(t =>
                c.NameKh.Contains(t, StringComparison.OrdinalIgnoreCase) ||
                (!string.IsNullOrEmpty(c.NameEn) && c.NameEn.Contains(t, StringComparison.OrdinalIgnoreCase)) ||
                t.Contains(c.NameKh, StringComparison.OrdinalIgnoreCase)));
        }

        var rate = parsed.Currency == "USD" ? _options.UsdToKhrRate : 1m;
        var splitCount = (parsed.SharedWith?.Count ?? 0) + 1;
        var userShareMinor = parsed.AmountMinor / splitCount;

        var dto = await txService.CreateAsync(user.Id, new CreateTransactionDto(
            parsed.Type,
            userShareMinor,
            parsed.Currency,
            category?.Id,
            string.IsNullOrWhiteSpace(parsed.Keyword) ? null : parsed.Keyword,
            DateTime.UtcNow,
            rate));

        string? splitNote = null;
        if (parsed.SharedWith != null && parsed.SharedWith.Count > 0 && parsed.Type == TransactionType.Expense)
        {
            var personService = scope.ServiceProvider.GetRequiredService<IPersonService>();
            var debtService = scope.ServiceProvider.GetRequiredService<IDebtService>();
            
            var existingPersons = await db.Persons.Where(p => p.UserId == user.Id).ToListAsync(ct);
            var debtMinor = parsed.AmountMinor / splitCount;
            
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
        var dayStart = DateTime.UtcNow.Date;
        var dayEnd = dayStart.AddDays(1);
        var todayTotal = await db.Transactions
            .Where(t => t.UserId == user.Id && t.Type == parsed.Type && t.Currency == parsed.Currency
                        && t.OccurredAt >= dayStart && t.OccurredAt < dayEnd)
            .SumAsync(t => (long?)t.AmountMinor, ct) ?? 0;

        var confirmMsg = await SendQuickAddConfirmAsync(chatId, dto, category?.NameKh, parsed.Keyword, todayTotal, userMessageId, splitNote, ct);
        if (confirmMsg is not null)
        {
            ScheduleMessagesDeletion(chatId, new List<int> { userMessageId, confirmMsg.MessageId }, 60);
        }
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

        var row1 = new List<InlineKeyboardButton>();
        if (dto.Type == TransactionType.Expense)
        {
            row1.Add(InlineKeyboardButton.WithCallbackData("អាហារ", $"qa_cat_{dto.Id}_food"));
            row1.Add(InlineKeyboardButton.WithCallbackData("កាហ្វេ", $"qa_cat_{dto.Id}_coffee"));
            row1.Add(InlineKeyboardButton.WithCallbackData("ធ្វើដំណើរ", $"qa_cat_{dto.Id}_transport"));
            row1.Add(InlineKeyboardButton.WithCallbackData("ទិញឥវ៉ាន់", $"qa_cat_{dto.Id}_shop"));
        }
        
        var row2 = new List<InlineKeyboardButton>
        {
            InlineKeyboardButton.WithCallbackData("មិនយក", $"qa_undo_{dto.Id}")
        };
        // URL button (not web_app) — opens the Mini App via the bot's start link and
        // never triggers BUTTON_TYPE_INVALID. Requires the bot username to be set.
        if (!string.IsNullOrWhiteSpace(_options.BotUsername))
        {
            row2.Add(InlineKeyboardButton.WithUrl("កែប្រែ",
                $"https://t.me/{_options.BotUsername}?startapp=edit{dto.Id}"));
        }

        var keyboardRows = new List<IEnumerable<InlineKeyboardButton>>();
        if (row1.Count > 0) keyboardRows.Add(row1);
        keyboardRows.Add(row2);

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

    /// <summary>Handles inline-button taps. Currently: quick-add Undo (qa_undo_{id}), debtor reporting paid (debt_paid_{id}), and owner confirming/rejecting.</summary>
    private async Task HandleCallbackQueryAsync(ITelegramBotClient bot, CallbackQuery cq, CancellationToken ct)
    {
        var data = cq.Data ?? string.Empty;
        
        if (data == "sub_ignore")
        {
            await bot.AnswerCallbackQuery(cq.Id, "មិនបានកត់ត្រាទេ", cancellationToken: ct);
            if (cq.Message is { } msgIgnore)
            {
                try { await bot.EditMessageText(msgIgnore.Chat.Id, msgIgnore.MessageId, "✅ បានបដិសេធមិនកត់ត្រាការចំណាយនេះ។", cancellationToken: ct); } catch { }
            }
            return;
        }

        if (data.StartsWith("sub_log_"))
        {
            var parts = data.Split('_', 6); // sub_log_amount_curr_catId_name
            if (parts.Length == 6 && long.TryParse(parts[2], out var amountMinor))
            {
                var currency = parts[3];
                var catId = long.TryParse(parts[4], out var c) ? c : (long?)null;
                var name = System.Net.WebUtility.UrlDecode(parts[5]);
                
                using var scope = _scopes.CreateScope();
                var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
                var txService = scope.ServiceProvider.GetRequiredService<ITransactionService>();
                
                var user = await db.Users.FirstOrDefaultAsync(u => u.TelegramUserId == cq.From.Id, ct);
                if (user is not null)
                {
                    var rate = currency == "USD" ? _options.UsdToKhrRate : 1m;
                    await txService.CreateAsync(user.Id, new CreateTransactionDto(
                        TransactionType.Expense, amountMinor, currency, catId, name, DateTime.UtcNow, rate));
                        
                    await bot.AnswerCallbackQuery(cq.Id, "បានកត់ត្រារួចរាល់", cancellationToken: ct);
                    if (cq.Message is { } msgLog)
                    {
                        var amtStr = currency == "USD" ? $"${amountMinor/100m:N2}" : $"{amountMinor}៛";
                        try { await bot.EditMessageText(msgLog.Chat.Id, msgLog.MessageId, $"✅ បានកត់ត្រាការចំណាយ {amtStr} សម្រាប់ {name} រួចរាល់។", cancellationToken: ct); } catch { }
                    }
                }
                else
                {
                    await bot.AnswerCallbackQuery(cq.Id, "រកមិនឃើញគណនី", cancellationToken: ct);
                }
            }
            return;
        }

        if (data.StartsWith("qa_undo_") && long.TryParse(data["qa_undo_".Length..], out var txId))
        {
            using var scope = _scopes.CreateScope();
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var txService = scope.ServiceProvider.GetRequiredService<ITransactionService>();

            var user = await db.Users.FirstOrDefaultAsync(u => u.TelegramUserId == cq.From.Id, ct);
            var deleted = user is not null && await txService.DeleteAsync(user.Id, txId);

            await bot.AnswerCallbackQuery(cq.Id, deleted ? "បានលុប" : "លុបមិនបាន", cancellationToken: ct);
            if (deleted && cq.Message is { } msg)
            {
                var msgIds = new List<int> { msg.MessageId };
                if (msg.ReplyToMessage is { } replyToMsg)
                    msgIds.Add(replyToMsg.MessageId);
                try { await bot.DeleteMessages(msg.Chat.Id, msgIds, cancellationToken: ct); } catch { }
            }
            return;
        }

        if (data.StartsWith("qa_cat_"))
        {
            var parts = data.Split('_');
            if (parts.Length == 4 && long.TryParse(parts[2], out var txIdCat))
            {
                var kw = parts[3];
                using var scope = _scopes.CreateScope();
                var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
                
                var user = await db.Users.FirstOrDefaultAsync(u => u.TelegramUserId == cq.From.Id, ct);
                var tx = user is not null ? await db.Transactions.FirstOrDefaultAsync(t => t.Id == txIdCat && t.UserId == user.Id, ct) : null;
                
                if (tx is not null)
                {
                    var terms = QuickAddCategoryMatcher.Synonyms(kw);
                    var cats = await db.Categories.Where(c => (c.UserId == null || c.UserId == user.Id) && c.Type == tx.Type).ToListAsync(ct);
                    var category = cats.FirstOrDefault(c => terms.Any(t =>
                        c.NameKh.Contains(t, StringComparison.OrdinalIgnoreCase) ||
                        (!string.IsNullOrEmpty(c.NameEn) && c.NameEn.Contains(t, StringComparison.OrdinalIgnoreCase)) ||
                        t.Contains(c.NameKh, StringComparison.OrdinalIgnoreCase)));
                        
                    if (category is not null)
                    {
                        tx.CategoryId = category.Id;
                        await db.SaveChangesAsync(ct);
                        await bot.AnswerCallbackQuery(cq.Id, $"បានប្តូរទៅ {category.NameKh}", cancellationToken: ct);
                        
                        if (cq.Message is { } msg)
                        {
                            var text = msg.Text ?? "";
                            text = System.Text.RegularExpressions.Regex.Replace(text, @"·.*(?=\n)", $"· {category.NameKh}");
                            try { await bot.EditMessageText(msg.Chat.Id, msg.MessageId, text, replyMarkup: msg.ReplyMarkup, cancellationToken: ct); } catch { }
                        }
                    }
                    else
                    {
                        await bot.AnswerCallbackQuery(cq.Id, "រកមិនឃើញប្រភេទនេះទេ", cancellationToken: ct);
                    }
                }
                else
                {
                    await bot.AnswerCallbackQuery(cq.Id, "រកមិនឃើញប្រតិបត្តិការទេ", cancellationToken: ct);
                }
            }
            return;
        }

        if (data.StartsWith("debt_snooze_") && long.TryParse(data["debt_snooze_".Length..], out var snoozeDebtId))
        {
            using var scope = _scopes.CreateScope();
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var debt = await db.Debts.FirstOrDefaultAsync(d => d.Id == snoozeDebtId, ct);
            if (debt is not null)
            {
                // Setting LastRemindedAt to tomorrow effectively snoozes it
                debt.LastRemindedAt = DateTime.UtcNow.AddDays(1);
                await db.SaveChangesAsync(ct);
                await bot.AnswerCallbackQuery(cq.Id, "បានពន្យាពេល១ថ្ងៃ", cancellationToken: ct);
                if (cq.Message is { } msg)
                {
                    try { await bot.EditMessageReplyMarkup(msg.Chat.Id, msg.MessageId, replyMarkup: null, cancellationToken: ct); }
                    catch { }
                }
            }
            else
            {
                await bot.AnswerCallbackQuery(cq.Id, "រកមិនឃើញបំណុលនេះទេ", cancellationToken: ct);
            }
            return;
        }

        // Debtor taps "សងមួយផ្នែក" → ask them to type the amount.
        if (data.StartsWith("debt_partial_") && long.TryParse(data["debt_partial_".Length..], out var partialReqDebtId))
        {
            _pendingPartial[cq.From.Id] = partialReqDebtId;
            await bot.AnswerCallbackQuery(cq.Id, cancellationToken: ct);
            if (cq.Message is { } pm)
                await bot.SendMessage(pm.Chat.Id, "សូមវាយចំនួនទឹកប្រាក់ដែលអ្នកបានសង (ឧ. 20000)៖", cancellationToken: ct);
            return;
        }

        // Debtor reports full payment.
        if (data.StartsWith("debt_paid_") && long.TryParse(data["debt_paid_".Length..], out var debtId))
        {
            var (sent, statusMsg) = await NotifyOwnerOfReportedPaymentAsync(bot, debtId, null, ct);
            await bot.AnswerCallbackQuery(cq.Id, statusMsg, cancellationToken: ct);
            if (sent && cq.Message is { } msg)
            {
                try { await bot.EditMessageReplyMarkup(msg.Chat.Id, msg.MessageId, replyMarkup: null, cancellationToken: ct); }
                catch { }
            }
            return;
        }

        // Owner confirms a reported payment. Data: debt_confirm_{id} (full) or debt_confirm_{id}_{amountMinor}.
        if (data.StartsWith("debt_confirm_"))
        {
            var confirmParts = data["debt_confirm_".Length..].Split('_');
            if (!long.TryParse(confirmParts[0], out var debtIdConfirm))
            {
                await bot.AnswerCallbackQuery(cq.Id, cancellationToken: ct);
                return;
            }
            long? reportedAmount = confirmParts.Length > 1 && long.TryParse(confirmParts[1], out var ra) ? ra : null;

            using var scope = _scopes.CreateScope();
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var debtService = scope.ServiceProvider.GetRequiredService<IDebtService>();

            var debt = await db.Debts
                .Include(d => d.Person)
                .Include(d => d.User)
                .Include(d => d.Payments)
                .FirstOrDefaultAsync(d => d.Id == debtIdConfirm, ct);

            if (debt is null)
            {
                await bot.AnswerCallbackQuery(cq.Id, "រកមិនឃើញបំណុលនេះទេ", cancellationToken: ct);
                return;
            }

            // Security check: only the owner can confirm
            if (debt.User.TelegramUserId != cq.From.Id)
            {
                await bot.AnswerCallbackQuery(cq.Id, "គ្មានសិទ្ធិបញ្ជាក់បំណុលនេះទេ", showAlert: true, cancellationToken: ct);
                return;
            }

            var remaining = debt.PrincipalMinor - debt.Payments.Sum(p => p.AmountMinor);
            if (remaining <= 0)
            {
                await bot.AnswerCallbackQuery(cq.Id, "បានសងរួចរាល់ហើយ", cancellationToken: ct);
                if (cq.Message is { } msg)
                {
                    await bot.EditMessageText(msg.Chat.Id, msg.MessageId, $"បំណុលនេះត្រូវបានសងរួចរាល់ហើយ ({FormatMinor(debt.PrincipalMinor, debt.Currency)})", cancellationToken: ct);
                }
                return;
            }

            var toRecord = reportedAmount is { } r ? Math.Min(r, remaining) : remaining;
            var amountText = FormatMinor(toRecord, debt.Currency);
            await debtService.RecordPaymentAsync(debt.UserId, debt.Id, new RecordPaymentDto(toRecord, debt.Currency, "confirmed via bot", null));

            await bot.AnswerCallbackQuery(cq.Id, "បានកត់ត្រាការសង", cancellationToken: ct);
            if (cq.Message is { } msgConfirm)
            {
                var leftover = remaining - toRecord;
                var tail = leftover > 0 ? $" (នៅសល់ {FormatMinor(leftover, debt.Currency)})" : "";
                await bot.EditMessageText(msgConfirm.Chat.Id, msgConfirm.MessageId, $"បានកត់ត្រាការសង {amountText} ពី {debt.Person.Name}{tail}", cancellationToken: ct);
            }
            return;
        }

        if (data.StartsWith("debt_reject_") && long.TryParse(data["debt_reject_".Length..], out var debtIdReject))
        {
            using var scope = _scopes.CreateScope();
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();

            var debt = await db.Debts
                .Include(d => d.Person)
                .Include(d => d.User)
                .FirstOrDefaultAsync(d => d.Id == debtIdReject, ct);

            if (debt is null)
            {
                await bot.AnswerCallbackQuery(cq.Id, "រកមិនឃើញបំណុលនេះទេ", cancellationToken: ct);
                return;
            }

            // Security check: only the owner can reject
            if (debt.User.TelegramUserId != cq.From.Id)
            {
                await bot.AnswerCallbackQuery(cq.Id, "គ្មានសិទ្ធិបដិសេធទេ", showAlert: true, cancellationToken: ct);
                return;
            }

            await bot.AnswerCallbackQuery(cq.Id, "បានបដិសេធ", cancellationToken: ct);
            if (cq.Message is { } msgReject)
            {
                await bot.EditMessageText(msgReject.Chat.Id, msgReject.MessageId, $"មិនទាន់ទទួលការទូទាត់ពី {debt.Person.Name} ទេ", cancellationToken: ct);
            }
            return;
        }

        // /debts list — owner fires a reminder for one debt.
        if (data.StartsWith("debt_remind_") && long.TryParse(data["debt_remind_".Length..], out var remindDebtId))
        {
            using var scope = _scopes.CreateScope();
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var reminder = scope.ServiceProvider.GetRequiredService<Services.Bot.IDebtReminderService>();

            var user = await db.Users.FirstOrDefaultAsync(u => u.TelegramUserId == cq.From.Id, ct);
            if (user is null)
            {
                await bot.AnswerCallbackQuery(cq.Id, "រកមិនឃើញគណនី", cancellationToken: ct);
                return;
            }
            var r = await reminder.RemindAsync(user.Id, remindDebtId, manual: true);
            var ok = r.Channel != Services.Bot.ReminderChannel.Skipped;
            await bot.AnswerCallbackQuery(cq.Id, ok ? "បានរំលឹក" : (r.Message ?? "រំលឹកមិនបាន"), cancellationToken: ct);
            return;
        }

        // /debts list — owner shows the KHQR for one debt.
        if (data.StartsWith("debt_khqr_") && long.TryParse(data["debt_khqr_".Length..], out var khqrDebtId))
        {
            await bot.AnswerCallbackQuery(cq.Id, cancellationToken: ct);
            if (cq.Message is { } m) await SendKhqrForDebtAsync(m.Chat.Id, khqrDebtId, ct);
            return;
        }

        // /debts list — owner marks a debt fully settled (records the remaining balance).
        if (data.StartsWith("debt_settle_") && long.TryParse(data["debt_settle_".Length..], out var settleDebtId))
        {
            using var scope = _scopes.CreateScope();
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var debtService = scope.ServiceProvider.GetRequiredService<IDebtService>();

            var user = await db.Users.FirstOrDefaultAsync(u => u.TelegramUserId == cq.From.Id, ct);
            var debt = user is not null
                ? await db.Debts.Include(d => d.Person).Include(d => d.Payments)
                    .FirstOrDefaultAsync(d => d.Id == settleDebtId && d.UserId == user.Id, ct)
                : null;
            if (debt is null)
            {
                await bot.AnswerCallbackQuery(cq.Id, "រកមិនឃើញបំណុលនេះទេ", cancellationToken: ct);
                return;
            }

            var remaining = debt.PrincipalMinor - debt.Payments.Sum(p => p.AmountMinor);
            if (remaining <= 0)
            {
                await bot.AnswerCallbackQuery(cq.Id, "បានសងរួចហើយ", cancellationToken: ct);
                return;
            }

            await debtService.RecordPaymentAsync(user!.Id, debt.Id,
                new RecordPaymentDto(remaining, debt.Currency, "settled via /debts", null));
            await bot.AnswerCallbackQuery(cq.Id, "បានកត់ត្រាសងពេញ", cancellationToken: ct);
            if (cq.Message is { } msgSettle)
            {
                try
                {
                    await bot.EditMessageText(msgSettle.Chat.Id, msgSettle.MessageId,
                        $"✅ {debt.Person.Name} បានសង {FormatMinor(debt.PrincipalMinor, debt.Currency)} ពេញលេញ", cancellationToken: ct);
                }
                catch { }
            }
            return;
        }

        await bot.AnswerCallbackQuery(cq.Id, cancellationToken: ct);
    }

    /// <summary>
    /// DMs the debt owner that the debtor reported a payment (full when amount is null),
    /// with confirm/reject buttons. Returns (sent, Khmer status line for the debtor).
    /// </summary>
    private async Task<(bool Sent, string Status)> NotifyOwnerOfReportedPaymentAsync(
        ITelegramBotClient bot, long debtId, long? specifiedAmountMinor, CancellationToken ct)
    {
        using var scope = _scopes.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var notificationService = scope.ServiceProvider.GetRequiredService<INotificationService>();

        var debt = await db.Debts
            .Include(d => d.Person).Include(d => d.User).Include(d => d.Payments)
            .FirstOrDefaultAsync(d => d.Id == debtId, ct);
        if (debt is null) return (false, "រកមិនឃើញបំណុលនេះទេ");

        var remaining = debt.PrincipalMinor - debt.Payments.Sum(p => p.AmountMinor);
        if (remaining <= 0) return (false, "បំណុលនេះត្រូវបានសងរួចរាល់ហើយ");

        var amount = specifiedAmountMinor is { } a ? Math.Min(a, remaining) : remaining;
        if (amount <= 0) return (false, "ចំនួនមិនត្រឹមត្រូវ");

        var ownerChatId = debt.User.TelegramUserId;
        if (ownerChatId is null) return (false, "ម្ចាស់បំណុលមិនមាន Telegram bot ទេ");

        var amountText = FormatMinor(amount, debt.Currency);
        try
        {
            await notificationService.CreateAsync(debt.UserId, "ការទូទាត់បំណុល",
                $"{debt.Person.Name} ប្រាប់ថាបានសង {amountText}", $"/debts/{debtId}");
        }
        catch (Exception ex) { _log.LogError(ex, "Failed to create notification for debt {DebtId}", debtId); }

        var text = $"{debt.Person.Name} ប្រាប់ថាបានសង {amountText}។\nតើអ្នកចង់បញ្ជាក់ថាទទួលបានឬទេ?";
        var kb = new InlineKeyboardMarkup(new[]
        {
            new[]
            {
                InlineKeyboardButton.WithCallbackData("បញ្ជាក់ទទួល", $"debt_confirm_{debtId}_{amount}"),
                InlineKeyboardButton.WithCallbackData("មិនទាន់", $"debt_reject_{debtId}")
            }
        });
        try
        {
            await bot.SendMessage(ownerChatId.Value, text, replyMarkup: kb, cancellationToken: ct);
            return (true, "បានផ្ញើទៅម្ចាស់បំណុល");
        }
        catch (Exception ex)
        {
            _log.LogWarning(ex, "Failed to DM owner {OwnerChatId}", ownerChatId);
            return (false, "មិនអាចផ្ញើទៅម្ចាស់បំណុលបានទេ");
        }
    }

    /// <summary>Handles a debtor's free-text amount after they tapped "សងមួយផ្នែក".</summary>
    private async Task HandlePartialAmountReplyAsync(long chatId, long debtorTgId, long debtId, string text, CancellationToken ct)
    {
        if (_sender.Client is null) return;

        var cleaned = text.Replace(",", "").Replace("$", "").Replace("៛", "").Trim();
        if (!decimal.TryParse(cleaned, NumberStyles.Any, CultureInfo.InvariantCulture, out var val) || val <= 0)
        {
            // Keep them pending so they can simply retry with a valid number.
            await _sender.Client.SendMessage(chatId, "សូមវាយលេខឱ្យបានត្រឹមត្រូវ (ឧ. 20000)។", cancellationToken: ct);
            return;
        }

        _pendingPartial.TryRemove(debtorTgId, out _);

        using var scope = _scopes.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var debt = await db.Debts.FirstOrDefaultAsync(d => d.Id == debtId, ct);
        if (debt is null)
        {
            await _sender.Client.SendMessage(chatId, "រកមិនឃើញបំណុលនេះទេ។", cancellationToken: ct);
            return;
        }

        var amountMinor = string.Equals(debt.Currency, "USD", StringComparison.OrdinalIgnoreCase)
            ? (long)Math.Round(val * 100)
            : (long)Math.Round(val);

        var (_, status) = await NotifyOwnerOfReportedPaymentAsync(_sender.Client, debtId, amountMinor, ct);
        await _sender.Client.SendMessage(chatId, status, cancellationToken: ct);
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

        var contentText = $"💸 **បំបែកវិក្កយបត្រ (Bill Split)**\n\nសរុប: {formattedTotal}\nបំបែកជា: {splitCount} នាក់\n\n👉 **ម្នាក់ត្រូវចេញ: {formattedSplit}**";
        
        var result = new Telegram.Bot.Types.InlineQueryResults.InlineQueryResultArticle(
            id: Guid.NewGuid().ToString(),
            title: $"បំបែក {formattedTotal} ជា {splitCount} នាក់",
            inputMessageContent: new Telegram.Bot.Types.InlineQueryResults.InputTextMessageContent(contentText) { ParseMode = ParseMode.Markdown }
        )
        {
            Description = $"ម្នាក់ត្រូវចេញ: {formattedSplit}"
        };

        await bot.AnswerInlineQuery(iq.Id, new[] { result }, cacheTime: 0, cancellationToken: ct);
    }

    // ---- Helpers ---------------------------------------------------------

    private async Task<Message?> SendTextWithAppButtonAsync(long chatId, string text, CancellationToken ct)
    {
        if (_sender.Client is null) return null;

        var miniAppUrl = _options.MiniAppUrl;
        if (string.IsNullOrWhiteSpace(miniAppUrl))
        {
            var username = _options.BotUsername;
            if (string.IsNullOrWhiteSpace(username))
            {
                return await _sender.Client.SendMessage(chatId, text, cancellationToken: ct);
            }

            try
            {
                var markup = new InlineKeyboardMarkup(new[]
                {
                    new[] { InlineKeyboardButton.WithUrl("បើកកម្មវិធី លុយខ្ញុំ", $"https://t.me/{username}?startapp") }
                });
                return await _sender.Client.SendMessage(chatId, text, replyMarkup: markup, cancellationToken: ct);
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
            return await _sender.Client.SendMessage(chatId, text, replyMarkup: markup, cancellationToken: ct);
        }
        catch (Exception ex)
        {
            _log.LogWarning(ex, "SendTextWithAppButton WithWebApp failed; falling back to plain text.");
            return await _sender.Client.SendMessage(chatId, text, cancellationToken: ct);
        }
    }

    private void ScheduleMessagesDeletion(long chatId, IEnumerable<int> messageIds, int delaySeconds)
    {
        _ = Task.Run(async () =>
        {
            try
            {
                await Task.Delay(TimeSpan.FromSeconds(delaySeconds));
                if (_sender.Client is not null)
                {
                    try { await _sender.Client.DeleteMessages(chatId, messageIds); }
                    catch { }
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
