using LuyKnhom.Api.Data;
using LuyKnhom.Api.Entities;
using Microsoft.EntityFrameworkCore;
using Telegram.Bot;

namespace LuyKnhom.Api.Services.Bot;

/// <summary>
/// Hangfire recurring job: analyzes user transactions to find recurring subscriptions
/// and sends an alert if a subscription is due soon.
/// </summary>
public class SubscriptionDetectorJob
{
    private readonly AppDbContext _db;
    private readonly ITelegramSender _sender;
    private readonly ILogger<SubscriptionDetectorJob> _log;

    public SubscriptionDetectorJob(
        AppDbContext db,
        ITelegramSender sender,
        ILogger<SubscriptionDetectorJob> log)
    {
        _db = db;
        _sender = sender;
        _log = log;
    }

    public async Task RunAsync()
    {
        if (!_sender.IsEnabled || _sender.Client is null)
        {
            _log.LogInformation("SubscriptionDetectorJob skipped — bot disabled.");
            return;
        }

        var users = await _db.Users.Where(u => u.TelegramUserId != null).ToListAsync();
        var now = DateTime.UtcNow;
        var threeMonthsAgo = now.AddMonths(-3);

        foreach (var user in users)
        {
            try
            {
                var transactions = await _db.Transactions
                    .Where(t => t.UserId == user.Id && t.Type == TransactionType.Expense && t.OccurredAt >= threeMonthsAgo)
                    .ToListAsync();
                    
                // Group by amount and category to find recurring patterns
                var groups = transactions
                    .GroupBy(t => new { t.AmountMinor, t.Currency, t.CategoryId })
                    .Where(g => g.Count() >= 2) // Happened at least twice in 3 months
                    .ToList();
                    
                foreach (var group in groups)
                {
                    var lastPayment = group.OrderByDescending(t => t.OccurredAt).First();
                    var daysSinceLast = (now - lastPayment.OccurredAt).TotalDays;
                    
                    // If it was paid around 25-35 days ago, it's likely a monthly subscription due now
                    if (daysSinceLast >= 25 && daysSinceLast <= 35)
                    {
                        var amountText = group.Key.Currency == "USD" 
                            ? $"${group.Key.AmountMinor / 100.0:N2}" 
                            : $"{group.Key.AmountMinor:N0}៛";
                            
                        var name = !string.IsNullOrWhiteSpace(lastPayment.Note) ? lastPayment.Note : "វិក្កយបត្រ (Bill)";
                        
                        var message = $"🔄 **ការរំលឹកការបង់ប្រាក់ប្រចាំខែ**\n\n" +
                                      $"មើលទៅអ្នកប្រហែលជាត្រូវបង់ប្រាក់សម្រាប់ **{name}** ចំនួន **{amountText}** ឆាប់ៗនេះ។\n\n" +
                                      $"តើខ្ញុំគួរកត់ត្រាការចំណាយនេះឥឡូវនេះទេ?";
                                      
                        var kb = new Telegram.Bot.Types.ReplyMarkups.InlineKeyboardMarkup(new[]
                        {
                            new[]
                            {
                                Telegram.Bot.Types.ReplyMarkups.InlineKeyboardButton.WithCallbackData(
                                    "បាទ/ចាស កត់ត្រា", $"sub_log_{group.Key.AmountMinor}_{group.Key.Currency}_{group.Key.CategoryId}_{System.Net.WebUtility.UrlEncode(name)}"),
                                Telegram.Bot.Types.ReplyMarkups.InlineKeyboardButton.WithCallbackData(
                                    "ទេ អរគុណ", "sub_ignore")
                            }
                        });
                                      
                        await _sender.Client.SendMessage(
                            user.TelegramUserId!.Value, 
                            message, 
                            parseMode: Telegram.Bot.Types.Enums.ParseMode.Markdown,
                            replyMarkup: kb);
                            
                        // Only send one subscription alert per run to avoid spamming
                        break; 
                    }
                }
            }
            catch (Exception ex)
            {
                _log.LogError(ex, "Failed to send subscription alert to user {UserId}", user.Id);
            }
        }
    }
}
