using LuyKnhom.Api.Data;
using LuyKnhom.Api.Entities;
using Microsoft.EntityFrameworkCore;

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

        var today = DateTime.UtcNow.Date;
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

        foreach (var debt in due)
        {
            try
            {
                await _reminder.RemindAsync(debt.UserId, debt.Id, manual: false);
            }
            catch (Exception ex)
            {
                _log.LogError(ex, "Failed sending automated reminder for debt {DebtId}", debt.Id);
            }
        }

        _log.LogInformation("DebtReminderJob processed {Count} due debts.", due.Count);
    }
}
