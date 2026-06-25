using LuyKnhom.Api.Data;
using LuyKnhom.Api.Entities;
using Microsoft.EntityFrameworkCore;

namespace LuyKnhom.Api.Services.Bot;

/// <summary>
/// Hangfire recurring job: remind about receivable debts due today/overdue.
/// If the debtor has started the bot we send the reminder + KHQR directly;
/// otherwise we nudge the owner with a shareable deep link.
/// </summary>
public class DebtReminderJob
{
    private readonly AppDbContext _db;
    private readonly IKhqrService _khqr;
    private readonly ITelegramSender _sender;
    private readonly IConfiguration _config;
    private readonly ILogger<DebtReminderJob> _log;

    public DebtReminderJob(
        AppDbContext db, IKhqrService khqr, ITelegramSender sender,
        IConfiguration config, ILogger<DebtReminderJob> log)
    {
        _db = db;
        _khqr = khqr;
        _sender = sender;
        _config = config;
        _log = log;
    }

    public async Task RunAsync()
    {
        if (!_sender.IsEnabled)
        {
            _log.LogInformation("DebtReminderJob skipped — bot disabled.");
            return;
        }

        var today = DateTime.UtcNow.Date.AddDays(1); // include all of today
        var due = await _db.Debts
            .Include(d => d.Person)
            .Include(d => d.User)
            .Include(d => d.Payments)
            .Where(d => d.Direction == DebtDirection.Receivable
                        && d.Status != DebtStatus.Paid
                        && d.DueDate != null && d.DueDate < today)
            .ToListAsync();

        var botUsername = _config["Telegram:BotUsername"];

        foreach (var debt in due)
        {
            var remaining = debt.PrincipalMinor - debt.Payments.Sum(p => p.AmountMinor);
            if (remaining <= 0) continue;

            // Debtor has started the bot → send them the reminder + KHQR.
            if (debt.Person.TelegramUserId is { } debtorChatId)
            {
                try
                {
                    var result = await _khqr.GenerateForDebtAsync(debt.UserId, debt.Id);
                    var png = Convert.FromBase64String(result.PngBase64);
                    await _sender.SendPhotoAsync(debtorChatId, png,
                        $"រំលឹក៖ បំណុល {remaining}{debt.Currency} ដល់កំណត់សងហើយ។ សូមជួយសងតាម KHQR។ 🙏");
                    continue;
                }
                catch (Exception ex)
                {
                    _log.LogWarning(ex, "Failed sending reminder to debtor for debt {DebtId}", debt.Id);
                }
            }

            // Otherwise nudge the owner with a shareable deep link.
            if (debt.User.TelegramUserId is { } ownerChatId)
            {
                var link = string.IsNullOrWhiteSpace(botUsername)
                    ? ""
                    : $"\nhttps://t.me/{botUsername}?start=debt_{debt.Id}";
                await _sender.SendTextAsync(ownerChatId,
                    $"រំលឹក៖ {debt.Person.Name} ជំពាក់អ្នក {remaining}{debt.Currency} ដល់កំណត់ហើយ។" +
                    $" ចែករំលែកតំណនេះដើម្បីទារ៖{link}");
            }
        }

        _log.LogInformation("DebtReminderJob processed {Count} due debts.", due.Count);
    }
}
