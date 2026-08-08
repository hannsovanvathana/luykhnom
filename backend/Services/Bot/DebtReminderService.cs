using System.Globalization;
using LuyKnhom.Api.Data;
using LuyKnhom.Api.Entities;
using Microsoft.EntityFrameworkCore;
using Telegram.Bot;
using Telegram.Bot.Types.ReplyMarkups;

namespace LuyKnhom.Api.Services.Bot;

public enum ReminderChannel { DebtorTelegram, OwnerShare, Skipped }

public record ReminderResult(
    ReminderChannel Channel,
    string Message,            // Khmer status for the UI / owner
    string? ShareUrl,          // t.me deep link when Channel == OwnerShare
    string? KhqrPngBase64,     // so the app can share the QR image too
    DateTime? LastRemindedAt);

public interface IDebtReminderService
{
    Task<ReminderResult> RemindAsync(long ownerUserId, long debtId, bool manual);
}

public class DebtReminderService : IDebtReminderService
{
    private readonly AppDbContext _db;
    private readonly IKhqrService _khqr;
    private readonly IKhqrCardRenderer _cardRenderer;
    private readonly ITelegramSender _sender;
    private readonly IConfiguration _config;
    private readonly ILogger<DebtReminderService> _log;
    private readonly IDebtLinkToken _debtLinks;

    private static readonly TimeSpan RemindCooldown = TimeSpan.FromMinutes(30);

    public DebtReminderService(
        AppDbContext db,
        IKhqrService khqr,
        IKhqrCardRenderer cardRenderer,
        ITelegramSender sender,
        IDebtLinkToken debtLinks,
        IConfiguration config,
        ILogger<DebtReminderService> log)
    {
        _db = db;
        _khqr = khqr;
        _cardRenderer = cardRenderer;
        _sender = sender;
        _debtLinks = debtLinks;
        _config = config;
        _log = log;
    }

    public async Task<ReminderResult> RemindAsync(long ownerUserId, long debtId, bool manual)
    {
        var debt = await _db.Debts
            .Include(d => d.Person)
            .Include(d => d.Payments)
            .FirstOrDefaultAsync(d => d.Id == debtId && d.UserId == ownerUserId);

        if (debt is null)
        {
            return new ReminderResult(ReminderChannel.Skipped, "រកមិនឃើញបំណុលនេះទេ", null, null, null);
        }

        var paid = debt.Payments
            .Where(p => p.VerificationStatus == PaymentVerificationStatus.Approved)
            .Sum(p => p.AmountMinor);
        var remaining = debt.PrincipalMinor - paid;

        var (canRemind, channel, skipReason) = ReminderDecision.Decide(
            debt.Direction,
            remaining,
            debt.Person.TelegramUserId,
            debt.LastRemindedAt,
            manual,
            RemindCooldown,
            DateTime.UtcNow);

        if (!canRemind)
        {
            return new ReminderResult(channel, skipReason ?? "មិនអាចរំលឹកបានទេ", null, null, debt.LastRemindedAt);
        }

        var amountText = FormatMinor(remaining, debt.Currency);

        // Case 1: Send via Bot to Debtor
        if (channel == ReminderChannel.DebtorTelegram && _sender.IsEnabled && _sender.Client is not null)
        {
            var debtorChatId = debt.Person.TelegramUserId!.Value;
            try
            {
                // Generate KHQR
                byte[]? png = null;
                string? caption = null;
                try
                {
                    var khqrResult = await _khqr.GenerateForDebtAsync(ownerUserId, debtId);
                    var owner = await _db.Users.FindAsync(ownerUserId);
                    var merchant = string.IsNullOrWhiteSpace(owner?.DisplayName) ? "លុយខ្ញុំ" : owner!.DisplayName;
                    png = RenderCardOrQr(merchant, khqrResult);
                    caption = BuildReminderCaption(debt.DueDate, amountText, hasKhqr: true, DateTime.UtcNow);
                }
                catch (Exception ex)
                {
                    _log.LogWarning(ex, "Failed to generate KHQR for direct reminder to debt {DebtId}", debtId);
                    caption = BuildReminderCaption(debt.DueDate, amountText, hasKhqr: false, DateTime.UtcNow);
                }

                var inlineKeyboard = new InlineKeyboardMarkup(new[]
                {
                    new[]
                    {
                        InlineKeyboardButton.WithCallbackData("សងពេញ", $"debt_paid_{debtId}"),
                        InlineKeyboardButton.WithCallbackData("សងមួយផ្នែក", $"debt_partial_{debtId}")
                    },
                    new[]
                    {
                        InlineKeyboardButton.WithCallbackData("រំលឹកថ្ងៃស្អែក", $"debt_snooze_{debtId}")
                    }
                });

                if (png != null)
                {
                    using var ms = new MemoryStream(png);
                    await _sender.Client.SendPhoto(
                        debtorChatId,
                        Telegram.Bot.Types.InputFile.FromStream(ms, "khqr.png"),
                        caption,
                        replyMarkup: inlineKeyboard);
                }
                else
                {
                    await _sender.Client.SendMessage(
                        debtorChatId,
                        caption,
                        replyMarkup: inlineKeyboard);
                }

                debt.LastRemindedAt = DateTime.UtcNow;
                await _db.SaveChangesAsync();

                return new ReminderResult(
                    ReminderChannel.DebtorTelegram,
                    $"បានផ្ញើរំលឹកទៅ {debt.Person.Name}",
                    null,
                    null,
                    debt.LastRemindedAt);
            }
            catch (Exception ex)
            {
                _log.LogWarning(ex, "Direct reminder to debtor {DebtorChatId} failed, falling back to Owner Share link", debtorChatId);
                // Fallback to OwnerShare
            }
        }

        // Case 2: Owner Share link (either debtor not on bot or direct send failed)
        var botUsername = _config["Telegram:BotUsername"];
        var link = string.IsNullOrWhiteSpace(botUsername)
            ? ""
            : $"https://t.me/{botUsername}?start=debt_{debtId}_{_debtLinks.Create(debtId)}";

        string? khqrBase64 = null;
        try
        {
            var result = await _khqr.GenerateForDebtAsync(ownerUserId, debtId);
            // Branded card (same template as the app's Make-KHQR page), not the bare QR —
            // this image is forwarded by the owner and shared from the app.
            var owner = await _db.Users.FindAsync(ownerUserId);
            var merchant = string.IsNullOrWhiteSpace(owner?.DisplayName) ? "លុយខ្ញុំ" : owner!.DisplayName;
            khqrBase64 = Convert.ToBase64String(RenderCardOrQr(merchant, result));
        }
        catch (Exception ex)
        {
            _log.LogWarning(ex, "Failed generating KHQR for owner share link fallback {DebtId}", debtId);
        }

        debt.LastRemindedAt = DateTime.UtcNow;
        await _db.SaveChangesAsync();

        var shareMsg = BuildOwnerShareMessage(debt.Person, amountText, link);

        return new ReminderResult(
            ReminderChannel.OwnerShare,
            shareMsg,
            link,
            khqrBase64,
            debt.LastRemindedAt);
    }

    /// <summary>
    /// Message the owner forwards to an un-connected debtor. A bot cannot cold-DM by
    /// phone/username, so we hand the owner the reminder text plus one-tap contact
    /// shortcuts (t.me/username, phone) and the connect link that enables auto-DMs later.
    /// </summary>
    private static string BuildOwnerShareMessage(Person person, string amountText, string link)
    {
        var lines = new List<string>
        {
            $"រំលឹក៖ {person.Name} ជំពាក់ {amountText}",
        };
        if (!string.IsNullOrWhiteSpace(person.TelegramUsername))
            lines.Add($"👉 បើកជជែក៖ https://t.me/{person.TelegramUsername.TrimStart('@')}");
        if (!string.IsNullOrWhiteSpace(person.Phone))
            lines.Add($"📞 {person.Phone}");
        if (!string.IsNullOrWhiteSpace(link))
            lines.Add($"🔗 ផ្ញើតំណនេះឲ្យគេ (ភ្ជាប់ ➜ បន្ទាប់រំលឹកដោយស្វ័យប្រវត្តិ)៖ {link}");
        return string.Join('\n', lines);
    }

    /// <summary>Builds a Khmer reminder caption whose firmness escalates with how overdue the debt is.</summary>
    private static string BuildReminderCaption(DateTime? dueDate, string amountText, bool hasKhqr, DateTime nowUtc)
    {
        var overdueDays = dueDate is { } dd ? (int)(nowUtc.Date - dd.Date).TotalDays : 0;
        string lead;
        if (overdueDays <= 0)
            lead = $"សួស្ដី! សូមរំលឹកដោយសុភាព៖ បំណុល {amountText} ដល់ថ្ងៃកំណត់សងហើយ។";
        else if (overdueDays <= 3)
            lead = $"សួស្ដី! បំណុល {amountText} ហួសកំណត់ {overdueDays} ថ្ងៃហើយ។ សូមជួយសង។";
        else if (overdueDays <= 7)
            lead = $"រំលឹក៖ បំណុល {amountText} ហួសកំណត់ {overdueDays} ថ្ងៃហើយ។ សូមជួយសងឆាប់។";
        else
            lead = $"រំលឹកសំខាន់៖ បំណុល {amountText} ហួសកំណត់ {overdueDays} ថ្ងៃហើយ។ សូមជួយសងជាបន្ទាន់។";

        return hasKhqr
            ? $"{lead}\nសូមស្កេន KHQR ខាងក្រោមដើម្បីសង។"
            : $"{lead}\n(ម្ចាស់បំណុលមិនទាន់កំណត់គណនី Bakong សម្រាប់ KHQR)";
    }

    private static string FormatMinor(long minor, string currency)
    {
        if (string.Equals(currency, "USD", StringComparison.OrdinalIgnoreCase))
            return $"${(minor / 100m).ToString("N2", CultureInfo.InvariantCulture)}";
        return $"{minor.ToString("N0", CultureInfo.InvariantCulture)}៛";
    }

    /// <summary>Render the branded KHQR card, falling back to the bare QR if it fails.</summary>
    private byte[] RenderCardOrQr(string merchantName, Dtos.KhqrResultDto result)
    {
        var qr = Convert.FromBase64String(result.PngBase64);
        try
        {
            var symbol = result.Amount.Currency == "USD" ? "$" : "៛";
            return _cardRenderer.Render(merchantName, FormatMinor(result.Amount.AmountMinor, result.Amount.Currency), symbol, qr);
        }
        catch (Exception ex)
        {
            _log.LogWarning(ex, "KHQR card render failed in reminder — sending bare QR");
            return qr;
        }
    }
}
