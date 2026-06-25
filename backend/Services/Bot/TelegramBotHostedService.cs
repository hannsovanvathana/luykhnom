using LuyKnhom.Api.Data;
using LuyKnhom.Api.Entities;
using Microsoft.EntityFrameworkCore;
using Telegram.Bot;
using Telegram.Bot.Polling;
using Telegram.Bot.Types;
using Telegram.Bot.Types.Enums;

namespace LuyKnhom.Api.Services.Bot;

/// <summary>
/// Long-polling bot for dev. Handles /start deep links (debt_&lt;id&gt;) and
/// quick-add messages ("កាហ្វេ 5000"). No-op when the bot is disabled.
/// </summary>
public class TelegramBotHostedService : BackgroundService
{
    private readonly ITelegramSender _sender;
    private readonly IServiceScopeFactory _scopes;
    private readonly ILogger<TelegramBotHostedService> _log;

    public TelegramBotHostedService(
        ITelegramSender sender, IServiceScopeFactory scopes, ILogger<TelegramBotHostedService> log)
    {
        _sender = sender;
        _scopes = scopes;
        _log = log;
    }

    protected override Task ExecuteAsync(CancellationToken stoppingToken)
    {
        if (!_sender.IsEnabled || _sender.Client is null)
        {
            _log.LogInformation("Telegram bot disabled (no token) — polling not started.");
            return Task.CompletedTask;
        }

        var options = new ReceiverOptions { AllowedUpdates = [UpdateType.Message] };
        _sender.Client.StartReceiving(HandleUpdateAsync, HandleErrorAsync, options, stoppingToken);
        _log.LogInformation("Telegram bot polling started.");
        return Task.CompletedTask;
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
            if (text.StartsWith("/start", StringComparison.OrdinalIgnoreCase))
                await HandleStartAsync(msg.Chat.Id, text, ct);
            else if (text.StartsWith('/'))
                await _sender.SendTextAsync(msg.Chat.Id,
                    "ផ្ញើសារ ឧ. \"កាហ្វេ 5000\" ដើម្បីកត់ត្រាចំណាយរហ័ស។", ct);
            else
                await HandleQuickAddAsync(msg.Chat.Id, fromId, text, ct);
        }
        catch (Exception ex)
        {
            _log.LogError(ex, "Bot update handling failed");
        }
    }

    private async Task HandleStartAsync(long chatId, string text, CancellationToken ct)
    {
        // "/start debt_5"
        var parts = text.Split(' ', 2, StringSplitOptions.RemoveEmptyEntries);
        var payload = parts.Length > 1 ? parts[1].Trim() : "";

        if (payload.StartsWith("debt_") && long.TryParse(payload[5..], out var debtId))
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
                    png, $"សូមជួយសង {result.Amount.AmountMinor}{result.Amount.Currency} តាម KHQR។ 🙏", ct);
            }
            catch (Exception ex)
            {
                await _sender.SendTextAsync(chatId,
                    "មិនអាចបង្កើត KHQR បានទេ (ម្ចាស់បំណុលមិនទាន់កំណត់គណនី Bakong)។", ct);
                _log.LogWarning(ex, "KHQR for /start debt failed");
            }
            return;
        }

        await _sender.SendTextAsync(chatId,
            "សួស្ដី! នេះជា bot លុយខ្ញុំ។ ផ្ញើ \"កាហ្វេ 5000\" ដើម្បីកត់ត្រាចំណាយ។", ct);
    }

    private async Task HandleQuickAddAsync(long chatId, long telegramUserId, string text, CancellationToken ct)
    {
        var parsed = QuickAddParser.Parse(text);
        if (parsed is null)
        {
            await _sender.SendTextAsync(chatId, "សូមសរសេរ ឧ. \"កាហ្វេ 5000\"។", ct);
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

        // Match an expense category by Khmer name keyword, else default to "ផ្សេងៗ".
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
            $"✅ កត់ត្រាចំណាយ {parsed.AmountMinor}៛ {(string.IsNullOrWhiteSpace(catName) ? "" : $"({catName})")}", ct);
    }
}
