using System.Globalization;
using LuyKnhom.Api.Data;
using LuyKnhom.Api.Entities;
using Microsoft.EntityFrameworkCore;
using Telegram.Bot;

namespace LuyKnhom.Api.Services.Bot;

public class WeeklyInsightJob
{
    private readonly AppDbContext _db;
    private readonly ITelegramSender _sender;
    private readonly ILogger<WeeklyInsightJob> _log;
    private readonly IAiService _ai;

    public WeeklyInsightJob(
        AppDbContext db,
        ITelegramSender sender,
        ILogger<WeeklyInsightJob> log,
        IAiService ai)
    {
        _db = db;
        _sender = sender;
        _log = log;
        _ai = ai;
    }

    public async Task RunAsync()
    {
        if (!_sender.IsEnabled || _sender.Client is null)
        {
            _log.LogInformation("WeeklyInsightJob skipped — bot disabled.");
            return;
        }

        var now = DateTime.UtcNow;
        var lastWeek = now.Date.AddDays(-7);
        var twoWeeksAgo = lastWeek.AddDays(-7);

        var users = await _db.Users.Where(u => u.TelegramUserId != null).ToListAsync();

        foreach (var user in users)
        {
            try
            {
                var txs = await _db.Transactions
                    .Include(t => t.Category)
                    .Where(t => t.UserId == user.Id && t.Type == TransactionType.Expense
                        && !t.IsTransfer && t.OccurredAt >= twoWeeksAgo)
                    .ToListAsync();

                var thisWeekTxs = txs.Where(t => t.OccurredAt >= lastWeek).ToList();
                var lastWeekTxs = txs.Where(t => t.OccurredAt < lastWeek).ToList();

                if (thisWeekTxs.Count == 0) continue;

                // Group by currency (just take the main one or most used)
                var mainCurrency = thisWeekTxs.GroupBy(t => t.Currency)
                                              .OrderByDescending(g => g.Count())
                                              .First().Key;

                var thisWeekTotal = thisWeekTxs.Where(t => t.Currency == mainCurrency).Sum(t => t.AmountMinor);
                var lastWeekTotal = lastWeekTxs.Where(t => t.Currency == mainCurrency).Sum(t => t.AmountMinor);

                var topCategory = thisWeekTxs.Where(t => t.Currency == mainCurrency)
                                             .GroupBy(t => t.Category?.NameKh ?? "ផ្សេងៗ")
                                             .OrderByDescending(g => g.Sum(t => t.AmountMinor))
                                             .FirstOrDefault();

                var jsonStats = $$"""
                {
                    "currency": "{{mainCurrency}}",
                    "thisWeekTotal": {{thisWeekTotal}},
                    "lastWeekTotal": {{lastWeekTotal}},
                    "topCategory": "{{topCategory?.Key ?? "None"}}",
                    "topCategoryTotal": {{topCategory?.Sum(t => t.AmountMinor) ?? 0}}
                }
                """;

                var aiMsg = await _ai.GenerateInsightAsync(jsonStats, user.RoastMode, spellOutNumbers: false, default);
                var msg = $"<b>របាយការណ៍សប្ដាហ៍នេះ ({mainCurrency})</b>\n\n";
                msg += $"អ្នកបានចាយអស់ <b>{FormatMinor(thisWeekTotal, mainCurrency)}</b>\n";
                if (topCategory != null)
                {
                    msg += $"ចំណាយច្រើនជាងគេគឺ <b>{topCategory.Key}</b>: {FormatMinor(topCategory.Sum(t => t.AmountMinor), mainCurrency)}\n\n";
                }
                msg += $"<b>AI {(user.RoastMode ? "Roast" : "Coach")}:</b>\n{aiMsg ?? (user.RoastMode ? "ចាយលុយខ្ជះខ្ជាយពេកហើយ គួរតែសន្សំខ្លះ!" : "ល្អណាស់ សូមបន្តសន្សំប្រាក់បន្តទៀត!")}";

                await _sender.Client.SendMessage(user.TelegramUserId!.Value, msg, Telegram.Bot.Types.Enums.ParseMode.Html);
            }
            catch (Exception ex)
            {
                _log.LogError(ex, "Failed sending weekly insight to user {UserId}", user.Id);
            }
        }
    }

    private static string FormatMinor(long minor, string currency)
    {
        if (string.Equals(currency, "USD", StringComparison.OrdinalIgnoreCase))
            return $"${(minor / 100m).ToString("N2", CultureInfo.InvariantCulture)}";
        return $"{minor.ToString("N0", CultureInfo.InvariantCulture)}៛";
    }
}
