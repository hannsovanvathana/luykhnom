using LuyKnhom.Api.Data;
using LuyKnhom.Api.Entities;
using Microsoft.EntityFrameworkCore;
using Telegram.Bot;

namespace LuyKnhom.Api.Services.Bot;

/// <summary>
/// Hangfire recurring job: send daily personalized insights to the user via the Telegram bot.
/// Sends a "Safe to Spend" limit message.
/// </summary>
public class DailyInsightsJob
{
    private readonly AppDbContext _db;
    private readonly ITelegramSender _sender;
    private readonly ILogger<DailyInsightsJob> _log;

    public DailyInsightsJob(
        AppDbContext db,
        ITelegramSender sender,
        ILogger<DailyInsightsJob> log)
    {
        _db = db;
        _sender = sender;
        _log = log;
    }

    public async Task RunAsync()
    {
        if (!_sender.IsEnabled || _sender.Client is null)
        {
            _log.LogInformation("DailyInsightsJob skipped — bot disabled.");
            return;
        }

        var users = await _db.Users.Where(u => u.TelegramUserId != null).ToListAsync();
        var now = DateTime.UtcNow;
        var monthStart = new DateTime(now.Year, now.Month, 1, 0, 0, 0, DateTimeKind.Utc);
        var nextMonth = monthStart.AddMonths(1);
        
        var daysInMonth = DateTime.DaysInMonth(now.Year, now.Month);
        var remainingDays = daysInMonth - now.Day + 1;

        foreach (var user in users)
        {
            try
            {
                var transactions = await _db.Transactions
                    .Where(t => t.UserId == user.Id && t.Currency == "KHR" && t.OccurredAt >= monthStart && t.OccurredAt < nextMonth)
                    .ToListAsync();
                    
                var income = transactions.Where(t => t.Type == TransactionType.Income).Sum(t => t.AmountMinor);
                var expense = transactions.Where(t => t.Type == TransactionType.Expense).Sum(t => t.AmountMinor);
                
                var balance = income - expense;
                
                if (balance > 0)
                {
                    var safeToSpend = balance / remainingDays;
                    var message = $"💡 **ទិន្នន័យប្រចាំថ្ងៃរបស់អ្នក**\n\n" +
                                  $"សមតុល្យខែនេះ: {balance:N0}៛\n" +
                                  $"ថ្ងៃសល់ក្នុងខែ: {remainingDays} ថ្ងៃ\n\n" +
                                  $"✨ **អ្នកអាចចាយបាន {safeToSpend:N0}៛ ក្នុងមួយថ្ងៃ**\n" +
                                  $"ដោយមានសុវត្ថិភាពដើម្បីកុំឲ្យអស់លុយមុនដាច់ខែ!";
                                  
                    await _sender.Client.SendMessage(user.TelegramUserId!.Value, message, parseMode: Telegram.Bot.Types.Enums.ParseMode.Markdown);
                }
            }
            catch (Exception ex)
            {
                _log.LogError(ex, "Failed to send daily insight to user {UserId}", user.Id);
            }
        }
    }
}
