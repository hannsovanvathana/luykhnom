using System.Security.Claims;
using System.Text.Json;
using LuyKnhom.Api.Data;
using LuyKnhom.Api.Entities;
using LuyKnhom.Api.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace LuyKnhom.Api.Controllers;

[ApiController]
[Authorize]
[Route("api/insights")]
public class InsightsController : ControllerBase
{
    private readonly AppDbContext _db;
    private readonly IAiService _ai;

    public InsightsController(AppDbContext db, IAiService ai)
    {
        _db = db;
        _ai = ai;
    }

    private long GetUserId() => long.Parse(User.FindFirst(ClaimTypes.NameIdentifier)?.Value ?? "0");

    /// <summary>AI-generated Khmer summary of recent spending (coach or roast per user setting).</summary>
    [HttpGet("ai-summary")]
    public async Task<IActionResult> AiSummary(CancellationToken ct)
    {
        if (!_ai.IsEnabled) return Ok(new { summary = (string?)null, aiEnabled = false });

        var userId = GetUserId();
        var roast = await _db.Users.Where(u => u.Id == userId).Select(u => u.RoastMode).FirstOrDefaultAsync(ct);
        var stats = await BuildStatsJsonAsync(userId, ct);
        var summary = await _ai.GenerateInsightAsync(stats, roast, ct);
        return Ok(new { summary, aiEnabled = true });
    }

    public class AskRequest { public string Question { get; set; } = ""; }

    /// <summary>Free-form Q&A over the user's finance data (Khmer/English only).</summary>
    [HttpPost("ask")]
    public async Task<IActionResult> Ask([FromBody] AskRequest req, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(req.Question)) return BadRequest(new { error = "Question is required." });
        if (!_ai.IsEnabled) return Ok(new { answer = (string?)null, aiEnabled = false });

        var stats = await BuildStatsJsonAsync(GetUserId(), ct);
        var answer = await _ai.AnswerQuestionAsync(req.Question, stats, ct);
        return Ok(new { answer, aiEnabled = true });
    }

    public record SubscriptionDto(string Name, long AmountMinor, string Currency, long? CategoryId, DateTime LastPaidAt, int TimesSeen);

    /// <summary>Recurring expenses detected in the last 3 months (same amount+category seen 2+ times).</summary>
    [HttpGet("subscriptions")]
    public async Task<ActionResult<IEnumerable<SubscriptionDto>>> Subscriptions(CancellationToken ct)
    {
        var userId = GetUserId();
        var since = DateTime.UtcNow.AddMonths(-3);
        var txs = await _db.Transactions
            .Where(t => t.UserId == userId && t.Type == TransactionType.Expense && t.OccurredAt >= since)
            .ToListAsync(ct);

        var subs = txs
            .GroupBy(t => new { t.AmountMinor, t.Currency, t.CategoryId })
            .Where(g => g.Count() >= 2)
            .Select(g =>
            {
                var last = g.OrderByDescending(t => t.OccurredAt).First();
                var name = !string.IsNullOrWhiteSpace(last.Note) ? last.Note! : "វិក្កយបត្រ";
                return new SubscriptionDto(name, g.Key.AmountMinor, g.Key.Currency, g.Key.CategoryId, last.OccurredAt, g.Count());
            })
            .OrderByDescending(s => s.LastPaidAt)
            .ToList();

        return Ok(subs);
    }

    public record AgingDto(long CurrentMinor, long Days1to30Minor, long Days31to60Minor, long Days61to90Minor, long Days90PlusMinor);
    public record CurrencyReportDto(
        string Currency,
        long CashMinor, long ReceivableMinor, long PayableMinor, long NetWorthMinor,
        AgingDto ReceivableAging, AgingDto PayableAging,
        long MonthIncomeMinor, long MonthExpenseMinor, long MonthNetMinor,
        long CollectedMinor, long OverdueReceivableMinor);
    public record FinancialReportDto(IReadOnlyList<CurrencyReportDto> Currencies, DateTime GeneratedAt);

    /// <summary>
    /// Accountant-grade snapshot per currency (no FX conversion, per the money rule):
    /// net worth = cash (all-time income − expense) + accounts receivable − accounts payable;
    /// AR/AP aging buckets by days past due; and this month's income statement (P&amp;L).
    /// </summary>
    [HttpGet("financial-report")]
    public async Task<ActionResult<FinancialReportDto>> FinancialReport(CancellationToken ct)
    {
        var userId = GetUserId();
        var now = DateTime.UtcNow;
        var monthStart = new DateTime(now.Year, now.Month, 1, 0, 0, 0, DateTimeKind.Utc);

        var txs = await _db.Transactions
            .Where(t => t.UserId == userId)
            .Select(t => new { t.Type, t.Currency, t.AmountMinor, t.OccurredAt })
            .ToListAsync(ct);

        var debts = await _db.Debts
            .Include(d => d.Payments)
            .Where(d => d.UserId == userId && d.Status != DebtStatus.Cancelled)
            .ToListAsync(ct);

        var currencies = new SortedSet<string>(StringComparer.Ordinal);
        foreach (var t in txs) currencies.Add(t.Currency);
        foreach (var d in debts) currencies.Add(d.Currency);
        if (currencies.Count == 0) currencies.Add("KHR");

        var blocks = new List<CurrencyReportDto>();
        foreach (var cur in currencies)
        {
            var income = txs.Where(t => t.Currency == cur && t.Type == TransactionType.Income).Sum(t => t.AmountMinor);
            var expense = txs.Where(t => t.Currency == cur && t.Type == TransactionType.Expense).Sum(t => t.AmountMinor);
            var monthIncome = txs.Where(t => t.Currency == cur && t.Type == TransactionType.Income && t.OccurredAt >= monthStart).Sum(t => t.AmountMinor);
            var monthExpense = txs.Where(t => t.Currency == cur && t.Type == TransactionType.Expense && t.OccurredAt >= monthStart).Sum(t => t.AmountMinor);
            var cash = income - expense;

            long receivable = 0, payable = 0, collected = 0;
            var ar = new long[5];
            var ap = new long[5];
            foreach (var d in debts.Where(d => d.Currency == cur))
            {
                var approved = d.Payments.Where(p => p.VerificationStatus == PaymentVerificationStatus.Approved).Sum(p => p.AmountMinor);
                var remaining = Math.Max(0, d.PrincipalMinor - approved);
                var b = AgeBucket(d.DueDate, now);
                if (d.Direction == DebtDirection.Receivable)
                {
                    collected += approved;                              // all-time collected (for collection-rate KPI)
                    if (remaining > 0 && d.Status != DebtStatus.Paid) { receivable += remaining; ar[b] += remaining; }
                }
                else if (remaining > 0 && d.Status != DebtStatus.Paid)
                {
                    payable += remaining; ap[b] += remaining;
                }
            }
            var overdueReceivable = ar[1] + ar[2] + ar[3] + ar[4];

            blocks.Add(new CurrencyReportDto(
                cur, cash, receivable, payable, cash + receivable - payable,
                new AgingDto(ar[0], ar[1], ar[2], ar[3], ar[4]),
                new AgingDto(ap[0], ap[1], ap[2], ap[3], ap[4]),
                monthIncome, monthExpense, monthIncome - monthExpense,
                collected, overdueReceivable));
        }

        return Ok(new FinancialReportDto(blocks, now));
    }

    /// <summary>0=current/not due, 1=1-30, 2=31-60, 3=61-90, 4=90+ days past due.</summary>
    private static int AgeBucket(DateTime? dueDate, DateTime now)
    {
        if (dueDate is not { } due || due.Date >= now.Date) return 0;
        var days = (now.Date - due.Date).Days;
        if (days <= 30) return 1;
        if (days <= 60) return 2;
        if (days <= 90) return 3;
        return 4;
    }

    /// <summary>Compact JSON of the last 3 months (per-currency totals + current-month category breakdown) for the AI.</summary>
    private async Task<string> BuildStatsJsonAsync(long userId, CancellationToken ct)
    {
        var now = DateTime.UtcNow;
        var since = new DateTime(now.Year, now.Month, 1, 0, 0, 0, DateTimeKind.Utc).AddMonths(-2);

        var txs = await _db.Transactions
            .Include(t => t.Category)
            .Where(t => t.UserId == userId && t.OccurredAt >= since)
            .ToListAsync(ct);

        var months = txs
            .GroupBy(t => new { t.OccurredAt.Year, t.OccurredAt.Month })
            .OrderBy(g => g.Key.Year).ThenBy(g => g.Key.Month)
            .Select(mg => new
            {
                month = $"{mg.Key.Year:D4}-{mg.Key.Month:D2}",
                byCurrency = mg.GroupBy(t => t.Currency).Select(cg => new
                {
                    currency = cg.Key,
                    incomeMinor = cg.Where(t => t.Type == TransactionType.Income).Sum(t => t.AmountMinor),
                    expenseMinor = cg.Where(t => t.Type == TransactionType.Expense).Sum(t => t.AmountMinor),
                }),
            });

        var thisMonth = $"{now.Year:D4}-{now.Month:D2}";
        var byCategory = txs
            .Where(t => t.Type == TransactionType.Expense && $"{t.OccurredAt.Year:D4}-{t.OccurredAt.Month:D2}" == thisMonth)
            .GroupBy(t => new { Name = t.Category != null ? t.Category.NameKh : "ផ្សេងៗ", t.Currency })
            .Select(g => new { category = g.Key.Name, currency = g.Key.Currency, expenseMinor = g.Sum(t => t.AmountMinor) })
            .OrderByDescending(x => x.expenseMinor)
            .Take(12);

        return JsonSerializer.Serialize(new { today = now.ToString("yyyy-MM-dd"), thisMonth, months, thisMonthByCategory = byCategory });
    }
}
