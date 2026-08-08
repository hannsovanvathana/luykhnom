using LuyKnhom.Api.Data;
using LuyKnhom.Api.Entities;
using Microsoft.EntityFrameworkCore;
using Telegram.Bot;

namespace LuyKnhom.Api.Services.Bot;

/// <summary>
/// Hangfire recurring job: remind about receivable debts due today/overdue.
/// Delegates to the shared IDebtReminderService to de-duplicate reminder delivery logic.
/// </summary>
public class DebtReminderJob
{
    private readonly AppDbContext _db;
    private readonly IDebtReminderService _reminder;
    private readonly ITelegramSender _sender;
    private readonly ILogger<DebtReminderJob> _log;

    public DebtReminderJob(
        AppDbContext db,
        IDebtReminderService reminder,
        ITelegramSender sender,
        ILogger<DebtReminderJob> log)
    {
        _db = db;
        _reminder = reminder;
        _sender = sender;
        _log = log;
    }

    public async Task RunAsync()
    {
        if (!_sender.IsEnabled)
        {
            _log.LogInformation("DebtReminderJob skipped — bot disabled.");
            return;
        }

        var today = FinanceCalendar.ToLocal(DateTime.UtcNow).Date;
        var allPending = await _db.Debts
            .Where(d => d.Direction == DebtDirection.Receivable
                        && d.Status != DebtStatus.Paid
                        && d.Status != DebtStatus.Cancelled
                        && d.DueDate != null)
            .ToListAsync();

        var due = allPending.Where(d => {
            var diffDays = (d.DueDate!.Value.Date - today).TotalDays;
            return diffDays == 7 || diffDays == 3 || diffDays == 1 || diffDays <= 0;
        }).ToList();

        // Owner Telegram ids, fetched once, so we can nudge owners about debtors the
        // bot can't reach directly (not connected to the bot yet).
        var ownerIds = due.Select(d => d.UserId).Distinct().ToList();
        var ownerTg = await _db.Users
            .Where(u => ownerIds.Contains(u.Id) && u.TelegramUserId != null)
            .ToDictionaryAsync(u => u.Id, u => u.TelegramUserId!.Value);

        int dmDebtor = 0, dmOwner = 0;
        foreach (var debt in due)
        {
            try
            {
                var result = await _reminder.RemindAsync(debt.UserId, debt.Id, manual: false);

                if (result.Channel == ReminderChannel.DebtorTelegram)
                {
                    dmDebtor++;
                }
                else if (result.Channel == ReminderChannel.OwnerShare
                         && _sender.Client is not null
                         && ownerTg.TryGetValue(debt.UserId, out var ownerChatId))
                {
                    // The debtor isn't on the bot — hand the owner a forwardable reminder.
                    if (!string.IsNullOrWhiteSpace(result.KhqrPngBase64))
                    {
                        using var ms = new MemoryStream(Convert.FromBase64String(result.KhqrPngBase64));
                        await _sender.Client.SendPhoto(ownerChatId,
                            Telegram.Bot.Types.InputFile.FromStream(ms, "khqr.png"), result.Message);
                    }
                    else
                    {
                        await _sender.Client.SendMessage(ownerChatId, result.Message);
                    }
                    dmOwner++;
                }
            }
            catch (Exception ex)
            {
                _log.LogError(ex, "Failed sending automated reminder for debt {DebtId}", debt.Id);
            }
        }

        _log.LogInformation("DebtReminderJob processed {Count} due debts (debtor DMs: {Debtor}, owner nudges: {Owner}).",
            due.Count, dmDebtor, dmOwner);
    }
}
