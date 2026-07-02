using Microsoft.Extensions.Options;
using LuyKnhom.Api.Auth;
using Telegram.Bot;

namespace LuyKnhom.Api.Services.Bot;

/// <summary>
/// Holds the shared bot client. Disabled (no-op) when no real token is configured,
/// so the app runs fine in dev without a bot.
/// </summary>
public interface ITelegramSender
{
    bool IsEnabled { get; }
    ITelegramBotClient? Client { get; }
    Task SendTextAsync(long chatId, string text, CancellationToken ct = default);
    /// <summary>Same, with inline buttons attached.</summary>
    Task SendTextAsync(long chatId, string text, Telegram.Bot.Types.ReplyMarkups.ReplyMarkup? replyMarkup, CancellationToken ct = default);
    Task SendPhotoAsync(long chatId, byte[] png, string caption, CancellationToken ct = default);
}

public class TelegramSender : ITelegramSender
{
    private readonly ILogger<TelegramSender> _log;

    public TelegramSender(IOptions<TelegramOptions> options, ILogger<TelegramSender> log)
    {
        _log = log;
        var token = options.Value.BotToken;
        if (!string.IsNullOrWhiteSpace(token) && token.Contains(':') && !token.StartsWith("REPLACE"))
        {
            Client = new TelegramBotClient(token);
            IsEnabled = true;
        }
    }

    public bool IsEnabled { get; }
    public ITelegramBotClient? Client { get; }

    public Task SendTextAsync(long chatId, string text, CancellationToken ct = default)
        => SendTextAsync(chatId, text, null, ct);

    public async Task SendTextAsync(long chatId, string text, Telegram.Bot.Types.ReplyMarkups.ReplyMarkup? replyMarkup, CancellationToken ct = default)
    {
        if (Client is null) return;
        try { await Client.SendMessage(chatId, text, replyMarkup: replyMarkup, cancellationToken: ct); }
        catch (Exception ex) { _log.LogWarning(ex, "SendText to {ChatId} failed", chatId); }
    }

    public async Task SendPhotoAsync(long chatId, byte[] png, string caption, CancellationToken ct = default)
    {
        if (Client is null) return;
        try
        {
            using var ms = new MemoryStream(png);
            await Client.SendPhoto(chatId, Telegram.Bot.Types.InputFile.FromStream(ms, "khqr.png"),
                caption, cancellationToken: ct);
        }
        catch (Exception ex) { _log.LogWarning(ex, "SendPhoto to {ChatId} failed", chatId); }
    }
}
