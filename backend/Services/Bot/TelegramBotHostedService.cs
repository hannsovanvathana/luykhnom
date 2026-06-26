using System.Globalization;
using LuyKnhom.Api.Auth;
using LuyKnhom.Api.Data;
using LuyKnhom.Api.Entities;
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
                new() { Command = "today",   Description = "ប្រតិបត្តិការថ្ងៃនេះ" },
                new() { Command = "help",    Description = "ជំនួយ" },
            }, cancellationToken: stoppingToken);
        }
        catch (Exception ex)
        {
            _log.LogWarning(ex, "SetMyCommands failed (non-fatal).");
        }

        var options = new ReceiverOptions { AllowedUpdates = [UpdateType.Message] };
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
        if (update.Message is not { } msg || string.IsNullOrWhiteSpace(msg.Text)) return;
        var fromId = msg.From?.Id ?? msg.Chat.Id;
        var text = msg.Text.Trim();

        try
        {
            // A command may look like "/help" or "/help@luyknhombot" — strip the suffix.
            if (text.StartsWith('/'))
            {
                var (cmd, rest) = SplitCommand(text);
                switch (cmd)
                {
                    case "/start":
                        await HandleStartAsync(msg.Chat.Id, rest, ct);
                        break;
                    case "/help":
                        await SendHelpAsync(msg.Chat.Id, ct);
                        break;
                    case "/app":
                        await SendAppAsync(msg.Chat.Id, ct);
                        break;
                    case "/balance":
                        await SendBalanceAsync(msg.Chat.Id, fromId, ct);
                        break;
                    case "/today":
                        await SendTodayAsync(msg.Chat.Id, fromId, ct);
                        break;
                    default:
                        await _sender.SendTextAsync(msg.Chat.Id,
                            "ពាក្យបញ្ជានេះមិនស្គាល់ទេ។ ប្រើ /help ដើម្បីមើលបញ្ជី។", ct);
                        break;
                }
                return;
            }

            // Free text → quick-add parser
            await HandleQuickAddAsync(msg.Chat.Id, fromId, text, ct);
        }
        catch (Exception ex)
        {
            _log.LogError(ex, "Bot update handling failed");
        }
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

    private async Task HandleStartAsync(long chatId, string payload, CancellationToken ct)
    {
        payload = payload.Trim();
        if (payload.StartsWith("debt_") && long.TryParse(payload[5..], out var debtId))
        {
            await SendKhqrForDebtAsync(chatId, debtId, ct);
            return;
        }

        var welcome =
            "សួស្ដី! 👋 នេះជា bot របស់ លុយខ្ញុំ។\n\n" +
            "• ផ្ញើសារ ឧ. \"កាហ្វេ 5000\" ដើម្បីកត់ត្រាចំណាយរហ័ស\n" +
            "• /app — បើកកម្មវិធី\n" +
            "• /balance — សមតុល្យខែនេះ\n" +
            "• /today — ប្រតិបត្តិការថ្ងៃនេះ\n" +
            "• /help — ជំនួយ";
        await SendTextWithAppButtonAsync(chatId, welcome, ct);
    }

    private Task SendHelpAsync(long chatId, CancellationToken ct)
    {
        var help =
            "📚 ពាក្យបញ្ជា:\n" +
            "/start — ចាប់ផ្ដើម\n" +
            "/app — បើកកម្មវិធី លុយខ្ញុំ\n" +
            "/balance — សមតុល្យខែនេះ\n" +
            "/today — ប្រតិបត្តិការថ្ងៃនេះ\n" +
            "/help — ជំនួយនេះ\n\n" +
            "ឬផ្ញើ \"<ចំណាំ> <ចំនួន>\" ដើម្បីកត់ត្រាចំណាយ ឧ. \"អាហារ 6500\"";
        return SendTextWithAppButtonAsync(chatId, help, ct);
    }

    private async Task SendAppAsync(long chatId, CancellationToken ct)
    {
        await SendTextWithAppButtonAsync(chatId, "👉 ចុចខាងក្រោមដើម្បីបើកកម្មវិធី លុយខ្ញុំ៖", ct);
    }

    private async Task SendBalanceAsync(long chatId, long telegramUserId, CancellationToken ct)
    {
        using var scope = _scopes.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var user = await db.Users.FirstOrDefaultAsync(u => u.TelegramUserId == telegramUserId, ct);
        if (user is null)
        {
            await _sender.SendTextAsync(chatId, "សូមបើកកម្មវិធី លុយខ្ញុំ ម្ដងសិន ដើម្បីភ្ជាប់គណនី។", ct);
            return;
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
            await _sender.SendTextAsync(chatId, $"📊 ខែ {now:yyyy-MM}: គ្មានប្រតិបត្តិការនៅឡើយទេ។", ct);
            return;
        }

        var lines = new List<string> { $"📊 សមតុល្យខែ {now:yyyy-MM}" };
        foreach (var cur in rows.Select(r => r.Currency).Distinct())
        {
            var inc = rows.FirstOrDefault(r => r.Currency == cur && r.Type == TransactionType.Income)?.Sum ?? 0;
            var exp = rows.FirstOrDefault(r => r.Currency == cur && r.Type == TransactionType.Expense)?.Sum ?? 0;
            lines.Add($"\n{cur}");
            lines.Add($"  ចំណូល: {FormatMinor(inc, cur)}");
            lines.Add($"  ចំណាយ: {FormatMinor(exp, cur)}");
            lines.Add($"  សមតុល្យ: {FormatMinor(inc - exp, cur)}");
        }
        await SendTextWithAppButtonAsync(chatId, string.Join('\n', lines), ct);
    }

    private async Task SendTodayAsync(long chatId, long telegramUserId, CancellationToken ct)
    {
        using var scope = _scopes.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var user = await db.Users.FirstOrDefaultAsync(u => u.TelegramUserId == telegramUserId, ct);
        if (user is null)
        {
            await _sender.SendTextAsync(chatId, "សូមបើកកម្មវិធី លុយខ្ញុំ ម្ដងសិន ដើម្បីភ្ជាប់គណនី។", ct);
            return;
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
            await _sender.SendTextAsync(chatId, "📅 ថ្ងៃនេះ: គ្មានប្រតិបត្តិការនៅឡើយទេ។", ct);
            return;
        }

        var lines = new List<string> { $"📅 ប្រតិបត្តិការថ្ងៃនេះ ({txs.Count}):" };
        foreach (var t in txs)
        {
            var sign = t.Type == TransactionType.Income ? "+" : "−";
            var name = t.Category?.NameKh ?? (t.Type == TransactionType.Income ? "ចំណូល" : "ចំណាយ");
            var note = string.IsNullOrWhiteSpace(t.Note) ? "" : $" — {t.Note}";
            lines.Add($"{sign}{FormatMinor(t.AmountMinor, t.Currency)} · {name}{note}");
        }
        await SendTextWithAppButtonAsync(chatId, string.Join('\n', lines), ct);
    }

    private async Task SendKhqrForDebtAsync(long chatId, long debtId, CancellationToken ct)
    {
        using var scope = _scopes.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var khqr = scope.ServiceProvider.GetRequiredService<IKhqrService>();

        var debt = await db.Debts.Include(d => d.Person)
            .FirstOrDefaultAsync(d => d.Id == debtId, ct);
        if (debt is null)
        {
            await _sender.SendTextAsync(chatId, "រកមិនឃើញបំណុលនេះទេ។", ct);
            return;
        }

        try
        {
            var result = await khqr.GenerateForDebtAsync(debt.UserId, debt.Id);
            var png = Convert.FromBase64String(result.PngBase64);
            await _sender.SendPhotoAsync(chatId,
                png, $"សូមជួយសង {FormatMinor(result.Amount.AmountMinor, result.Amount.Currency)} តាម KHQR។ 🙏", ct);
        }
        catch (Exception ex)
        {
            await _sender.SendTextAsync(chatId,
                "មិនអាចបង្កើត KHQR បានទេ (ម្ចាស់បំណុលមិនទាន់កំណត់គណនី Bakong)។", ct);
            _log.LogWarning(ex, "KHQR for /start debt failed");
        }
    }

    private async Task HandleQuickAddAsync(long chatId, long telegramUserId, string text, CancellationToken ct)
    {
        var parsed = QuickAddParser.Parse(text);
        if (parsed is null)
        {
            await _sender.SendTextAsync(chatId,
                "សូមសរសេរ ឧ. \"កាហ្វេ 5000\" ឬប្រើ /help។", ct);
            return;
        }

        using var scope = _scopes.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();

        var user = await db.Users.FirstOrDefaultAsync(u => u.TelegramUserId == telegramUserId, ct);
        if (user is null)
        {
            await _sender.SendTextAsync(chatId,
                "សូមបើកកម្មវិធី លុយខ្ញុំ ក្នុង Telegram ម្ដងសិន ដើម្បីភ្ជាប់គណនី។", ct);
            return;
        }

        Category? category = null;
        if (!string.IsNullOrWhiteSpace(parsed.Keyword))
        {
            category = await db.Categories
                .Where(c => (c.UserId == null || c.UserId == user.Id) && c.Type == TransactionType.Expense)
                .FirstOrDefaultAsync(c => c.NameKh.Contains(parsed.Keyword) || parsed.Keyword.Contains(c.NameKh), ct);
        }

        var tx = new Transaction
        {
            UserId = user.Id,
            CategoryId = category?.Id,
            Type = TransactionType.Expense,
            AmountMinor = parsed.AmountMinor,
            Currency = "KHR",
            RateSnapshot = 1m,
            Note = string.IsNullOrWhiteSpace(parsed.Keyword) ? null : parsed.Keyword,
            OccurredAt = DateTime.UtcNow,
            CreatedAt = DateTime.UtcNow
        };
        db.Transactions.Add(tx);
        await db.SaveChangesAsync(ct);

        var catName = category?.NameKh ?? parsed.Keyword;
        await _sender.SendTextAsync(chatId,
            $"✅ កត់ត្រាចំណាយ {FormatMinor(parsed.AmountMinor, "KHR")} {(string.IsNullOrWhiteSpace(catName) ? "" : $"({catName})")}", ct);
    }

    // ---- Helpers ---------------------------------------------------------

    private async Task SendTextWithAppButtonAsync(long chatId, string text, CancellationToken ct)
    {
        if (_sender.Client is null) return;

        var url = _options.MiniAppUrl;
        if (string.IsNullOrWhiteSpace(url))
        {
            await _sender.SendTextAsync(chatId, text, ct);
            return;
        }

        try
        {
            var markup = new InlineKeyboardMarkup(new[]
            {
                new[] { InlineKeyboardButton.WithWebApp("បើកកម្មវិធី លុយខ្ញុំ", new WebAppInfo { Url = url }) }
            });
            await _sender.Client.SendMessage(chatId, text, replyMarkup: markup, cancellationToken: ct);
        }
        catch (Exception ex)
        {
            _log.LogWarning(ex, "SendTextWithAppButton failed; falling back to plain text.");
            await _sender.SendTextAsync(chatId, text, ct);
        }
    }

    /// <summary>Pretty-print minor units: KHR = whole riel, USD = cents/100.</summary>
    private static string FormatMinor(long minor, string currency)
    {
        if (string.Equals(currency, "USD", StringComparison.OrdinalIgnoreCase))
            return $"${(minor / 100m).ToString("N2", CultureInfo.InvariantCulture)}";
        return $"{minor.ToString("N0", CultureInfo.InvariantCulture)}៛";
    }
}
