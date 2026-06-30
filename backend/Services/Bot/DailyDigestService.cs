using LuyKnhom.Api.Data;
using LuyKnhom.Api.Entities;
using Microsoft.EntityFrameworkCore;
using System.Globalization;

namespace LuyKnhom.Api.Services.Bot;

public class DailyDigestService
{
    private readonly IServiceProvider _provider;
    private readonly ILogger<DailyDigestService> _log;

    public DailyDigestService(IServiceProvider provider, ILogger<DailyDigestService> log)
    {
        _provider = provider;
        _log = log;
    }

    public async Task SendMorningSummariesAsync()
    {
        using var scope = _provider.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var sender = scope.ServiceProvider.GetRequiredService<ITelegramSender>();

        if (!sender.IsEnabled) return;

        var yesterday = DateTime.UtcNow.Date.AddDays(-1);
        var today = DateTime.UtcNow.Date;

        var users = await db.Users
            .Where(u => u.TelegramUserId != null)
            .ToListAsync();

        foreach (var user in users)
        {
            try
            {
                var expenses = await db.Transactions
                    .Where(t => t.UserId == user.Id && t.Type == TransactionType.Expense && t.OccurredAt >= yesterday && t.OccurredAt < today)
                    .GroupBy(t => t.Currency)
                    .Select(g => new { Currency = g.Key, Total = g.Sum(x => x.AmountMinor) })
                    .ToListAsync();

                if (expenses.Count == 0) continue; // Skip if no spending yesterday

                var msg = new System.Text.StringBuilder();
                msg.AppendLine("🌅 អរុណសួស្ដី! សង្ខេបព្រឹក");
                msg.AppendLine("ម្សិលមិញអ្នកបានចំណាយ៖");

                foreach (var exp in expenses)
                {
                    msg.AppendLine($"• {FormatMinor(exp.Total, exp.Currency)}");
                }

                // Quick look at remaining budget for current month
                var targetMonth = new DateTime(today.Year, today.Month, 1, 0, 0, 0, DateTimeKind.Utc);
                var nextMonth = targetMonth.AddMonths(1);

                var budgets = await db.Budgets
                    .Include(b => b.Category)
                    .Where(b => b.UserId == user.Id && b.Month == targetMonth)
                    .ToListAsync();

                if (budgets.Any())
                {
                    msg.AppendLine("\n📊 ថវិកាខែនេះដែលនៅសល់៖");
                    foreach (var b in budgets)
                    {
                        var spent = await db.Transactions
                            .Where(t => t.UserId == user.Id && t.CategoryId == b.CategoryId && t.Type == TransactionType.Expense
                                && t.Currency == b.Currency && t.OccurredAt >= targetMonth && t.OccurredAt < nextMonth)
                            .SumAsync(t => (long?)t.AmountMinor) ?? 0;
                        
                        var remaining = b.AmountMinor - spent;
                        var emoji = remaining > 0 ? "✅" : "⚠️";
                        msg.AppendLine($"{emoji} {b.Category?.NameKh}: {FormatMinor(remaining, b.Currency)}");
                    }
                }

                await sender.SendTextAsync(user.TelegramUserId!.Value, msg.ToString());
            }
            catch (Exception ex)
            {
                _log.LogWarning(ex, "Failed to send morning digest to {UserId}", user.Id);
            }
        }
    }

    /// <summary>Evening nudge (~8pm ICT) to active users: today's spend so far + a gentle
    /// "forget to log anything?" prompt. Targets users active in the last 7 days so dormant
    /// accounts aren't pestered.</summary>
    public async Task SendEveningCheckInAsync()
    {
        using var scope = _provider.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var sender = scope.ServiceProvider.GetRequiredService<ITelegramSender>();

        if (!sender.IsEnabled) return;

        var today = DateTime.UtcNow.Date;
        var tomorrow = today.AddDays(1);
        var weekAgo = today.AddDays(-7);

        var users = await db.Users.Where(u => u.TelegramUserId != null).ToListAsync();

        foreach (var user in users)
        {
            try
            {
                // Only nudge recently-active users.
                var active = await db.Transactions.AnyAsync(t => t.UserId == user.Id && t.OccurredAt >= weekAgo);
                if (!active) continue;

                var expenses = await db.Transactions
                    .Where(t => t.UserId == user.Id && t.Type == TransactionType.Expense && !t.IsTransfer
                        && t.OccurredAt >= today && t.OccurredAt < tomorrow)
                    .GroupBy(t => t.Currency)
                    .Select(g => new { Currency = g.Key, Total = g.Sum(x => x.AmountMinor) })
                    .ToListAsync();

                var msg = new System.Text.StringBuilder();
                if (expenses.Count == 0)
                {
                    msg.AppendLine("🌙 ល្ងាចហើយ! ថ្ងៃនេះអ្នកមិនទាន់កត់ត្រាការចំណាយទេ។");
                    msg.AppendLine("ភ្លេចបញ្ចូលអ្វីទេ? ឧ. «កាហ្វេ 5000»");
                }
                else
                {
                    msg.AppendLine("🌙 សង្ខេបល្ងាច — ថ្ងៃនេះអ្នកបានចំណាយ៖");
                    foreach (var e in expenses) msg.AppendLine($"• {FormatMinor(e.Total, e.Currency)}");
                    msg.AppendLine("\nភ្លេចបញ្ចូលអ្វីទៀតទេ?");
                }

                await sender.SendTextAsync(user.TelegramUserId!.Value, msg.ToString());
            }
            catch (Exception ex)
            {
                _log.LogWarning(ex, "Failed to send evening check-in to {UserId}", user.Id);
            }
        }
    }

    private static string FormatMinor(long minor, string currency) =>
        string.Equals(currency, "USD", StringComparison.OrdinalIgnoreCase)
            ? "$" + (minor / 100m).ToString("N2", CultureInfo.InvariantCulture)
            : minor.ToString("N0", CultureInfo.InvariantCulture) + "៛";
}
