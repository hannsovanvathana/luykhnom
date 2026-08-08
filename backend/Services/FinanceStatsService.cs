using System.Text.Json;
using LuyKnhom.Api.Data;
using LuyKnhom.Api.Entities;
using Microsoft.EntityFrameworkCore;

namespace LuyKnhom.Api.Services;

/// <summary>
/// Builds the finance-stats JSON the AI consumes for insights and Q&amp;A.
/// Shared by <c>InsightsController</c> (web "ask") and the Telegram bot's <c>/ask</c>
/// so both feed the model an identical, rich view of the user's data.
/// </summary>
public interface IFinanceStatsService
{
    Task<string> BuildStatsJsonAsync(long userId, CancellationToken ct);
}

public class FinanceStatsService : IFinanceStatsService
{
    private readonly AppDbContext _db;

    public FinanceStatsService(AppDbContext db) => _db = db;

    /// <summary>
    /// A comprehensive snapshot the AI can reason over: 3-month income/expense, this month's
    /// category breakdown, cash balances, net worth, debts (AR/AP + top people), budgets with
    /// spent/remaining, savings goals, and recent transactions. All amounts are integer minor
    /// units (KHR = riel, USD = cents). Lists are capped to keep the prompt small.
    /// </summary>
    public async Task<string> BuildStatsJsonAsync(long userId, CancellationToken ct)
    {
        var now = FinanceCalendar.ToLocal(DateTime.UtcNow);
        var (monthStart, nextMonth) = FinanceCalendar.MonthRangeUtc(now.Year, now.Month);
        var firstLocalMonth = new DateTime(now.Year, now.Month, 1).AddMonths(-2);
        var (since, _) = FinanceCalendar.MonthRangeUtc(firstLocalMonth.Year, firstLocalMonth.Month);
        var thisMonth = $"{now.Year:D4}-{now.Month:D2}";

        // ----- Operating income/expense (exclude financing transfers) -----
        var txs = await _db.Transactions
            .Include(t => t.Category)
            .Where(t => t.UserId == userId && t.OccurredAt >= since && !t.IsTransfer)
            .ToListAsync(ct);

        var months = txs
            .GroupBy(t => FinanceCalendar.ToLocal(t.OccurredAt))
            .GroupBy(t => new { t.Key.Year, t.Key.Month }, g => g)
            .OrderBy(g => g.Key.Year).ThenBy(g => g.Key.Month)
            .Select(mg => new
            {
                month = $"{mg.Key.Year:D4}-{mg.Key.Month:D2}",
                byCurrency = mg.SelectMany(t => t).GroupBy(t => t.Currency).Select(cg => new
                {
                    currency = cg.Key,
                    incomeMinor = cg.Where(t => t.Type == TransactionType.Income).Sum(t => t.AmountMinor),
                    expenseMinor = cg.Where(t => t.Type == TransactionType.Expense).Sum(t => t.AmountMinor),
                }),
            });

        var byCategory = txs
            .Where(t => t.Type == TransactionType.Expense && t.OccurredAt >= monthStart && t.OccurredAt < nextMonth)
            .GroupBy(t => new { Name = t.Category != null ? t.Category.NameKh : "ផ្សេងៗ", t.Currency })
            .Select(g => new { category = g.Key.Name, currency = g.Key.Currency, expenseMinor = g.Sum(t => t.AmountMinor) })
            .OrderByDescending(x => x.expenseMinor)
            .Take(12);

        // ----- Cash balance per currency (includes transfers — real cash movement) -----
        var balances = await _db.Transactions
            .Where(t => t.UserId == userId)
            .GroupBy(t => t.Currency)
            .Select(g => new
            {
                currency = g.Key,
                balanceMinor = g.Sum(t => t.Type == TransactionType.Income ? t.AmountMinor : -t.AmountMinor)
            })
            .ToListAsync(ct);

        // ----- Debts (AR/AP) — remaining = principal − approved payments -----
        var openDebts = await _db.Debts
            .Include(d => d.Person).Include(d => d.Payments)
            .Where(d => d.UserId == userId && d.Status != DebtStatus.Paid && d.Status != DebtStatus.Cancelled)
            .ToListAsync(ct);

        long Remaining(Debt d) => Math.Max(0,
            d.PrincipalMinor - d.Payments.Where(p => p.VerificationStatus == PaymentVerificationStatus.Approved).Sum(p => p.AmountMinor));

        var receivable = openDebts.Where(d => d.Direction == DebtDirection.Receivable)
            .GroupBy(d => d.Currency).Select(g => new { currency = g.Key, minor = g.Sum(Remaining) });
        var payable = openDebts.Where(d => d.Direction == DebtDirection.Payable)
            .GroupBy(d => d.Currency).Select(g => new { currency = g.Key, minor = g.Sum(Remaining) });
        var topPeopleOweMe = openDebts.Where(d => d.Direction == DebtDirection.Receivable)
            .Select(d => new { person = d.Person.Name, remainingMinor = Remaining(d), d.Currency, dueDate = d.DueDate })
            .Where(x => x.remainingMinor > 0)
            .OrderByDescending(x => x.remainingMinor).Take(5);

        // ----- Budgets this month with spent + remaining -----
        var budgets = await _db.Budgets
            .Include(b => b.Category)
            .Where(b => b.UserId == userId && b.Month == monthStart)
            .ToListAsync(ct);
        var budgetView = budgets.Select(b =>
        {
            var spent = txs.Where(t => t.Type == TransactionType.Expense && t.CategoryId == b.CategoryId
                && t.Currency == b.Currency && t.OccurredAt >= monthStart && t.OccurredAt < nextMonth)
                .Sum(t => t.AmountMinor);
            return new
            {
                category = b.Category != null ? b.Category.NameKh : "?",
                currency = b.Currency,
                budgetMinor = b.AmountMinor,
                spentMinor = spent,
                remainingMinor = b.AmountMinor - spent
            };
        });

        // ----- Savings goals -----
        var goals = await _db.Goals
            .Where(g => g.UserId == userId)
            .OrderByDescending(g => g.CreatedAt).Take(5)
            .Select(g => new { g.Title, g.Currency, currentMinor = g.CurrentAmountMinor, targetMinor = g.TargetAmountMinor, g.TargetDate })
            .ToListAsync(ct);

        // ----- Recent transactions (latest 10) -----
        var recent = await _db.Transactions
            .Where(t => t.UserId == userId && !t.IsTransfer)
            .OrderByDescending(t => t.OccurredAt).ThenByDescending(t => t.Id).Take(10)
            .Select(t => new
            {
                date = t.OccurredAt.ToString("yyyy-MM-dd"),
                type = t.Type == TransactionType.Income ? "income" : "expense",
                amountMinor = t.AmountMinor,
                t.Currency,
                category = t.Category != null ? t.Category.NameKh : null,
                note = t.Note
            })
            .ToListAsync(ct);

        return JsonSerializer.Serialize(new
        {
            today = now.ToString("yyyy-MM-dd"),
            thisMonth,
            cashBalanceByCurrency = balances,
            months,
            thisMonthByCategory = byCategory,
            debts = new
            {
                peopleOweMe = receivable,        // accounts receivable
                iOwePeople = payable,            // accounts payable
                topPeopleOweMe
            },
            budgets = budgetView,
            savingsGoals = goals,
            recentTransactions = recent
        });
    }
}
