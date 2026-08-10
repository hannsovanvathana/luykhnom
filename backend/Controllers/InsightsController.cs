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
    private readonly IConfiguration _config;
    private readonly IFinanceStatsService _stats;

    public InsightsController(AppDbContext db, IAiService ai, IConfiguration config, IFinanceStatsService stats)
    {
        _db = db;
        _ai = ai;
        _config = config;
        _stats = stats;
    }

    private long GetUserId() => long.Parse(User.FindFirst(ClaimTypes.NameIdentifier)?.Value ?? "0");

    /// <summary>AI-generated Khmer summary of recent spending (coach or roast per user setting).</summary>
    [HttpGet("ai-summary")]
    public async Task<IActionResult> AiSummary(CancellationToken ct)
    {
        if (!_ai.IsEnabled) return Ok(new { summary = (string?)null, aiEnabled = false });

        var userId = GetUserId();
        var roast = await _db.Users.Where(u => u.Id == userId).Select(u => u.RoastMode).FirstOrDefaultAsync(ct);
        var stats = await _stats.BuildStatsJsonAsync(userId, ct);
        var summary = await _ai.GenerateInsightAsync(stats, roast, spellOutNumbers: false, ct);
        return Ok(new { summary, aiEnabled = true });
    }

    public class AskRequest { public string Question { get; set; } = ""; }

    /// <summary>Free-form Q&A over the user's finance data (Khmer/English only).</summary>
    [HttpPost("ask")]
    public async Task<IActionResult> Ask([FromBody] AskRequest req, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(req.Question)) return BadRequest(new { error = "Question is required." });
        if (!_ai.IsEnabled) return Ok(new { answer = (string?)null, aiEnabled = false });

        var stats = await _stats.BuildStatsJsonAsync(GetUserId(), ct);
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
            .Where(t => t.UserId == userId && t.Type == TransactionType.Expense && !t.IsTransfer && t.OccurredAt >= since)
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
    public record CategoryBudgetDto(string Category, long SpentMinor, long BudgetMinor);
    public record CurrencyReportDto(
        string Currency,
        long CashMinor, long ReceivableMinor, long PayableMinor, long NetWorthMinor,
        AgingDto ReceivableAging, AgingDto PayableAging,
        long MonthIncomeMinor, long MonthExpenseMinor, long MonthNetMinor,
        long CollectedMinor, long OverdueReceivableMinor,
        long AccruedPenaltyMinor,
        IReadOnlyList<CategoryBudgetDto> MonthByCategory);
    public record FinancialReportDto(
        IReadOnlyList<CurrencyReportDto> Currencies, DateTime GeneratedAt,
        long CombinedNetWorthKhrMinor, decimal UsdToKhrRate);

    public record TrendPointDto(string Month, long IncomeMinor, long ExpenseMinor);
    public record CurrencyTrendDto(string Currency, IReadOnlyList<TrendPointDto> Months);
    public record TrendsDto(IReadOnlyList<CurrencyTrendDto> Currencies);

    /// <summary>
    /// Accountant-grade snapshot per currency (no FX conversion, per the money rule):
    /// net worth = cash (all-time income − expense) + accounts receivable − accounts payable;
    /// AR/AP aging buckets by days past due; and this month's income statement (P&amp;L).
    /// </summary>
    [HttpGet("financial-report")]
    public async Task<ActionResult<FinancialReportDto>> FinancialReport(CancellationToken ct)
    {
        var userId = GetUserId();
        var generatedAt = DateTime.UtcNow;
        var now = FinanceCalendar.ToLocal(generatedAt);
        var (monthStart, monthEnd) = FinanceCalendar.MonthRangeUtc(now.Year, now.Month);
        var budgetMonth = FinanceCalendar.BudgetMonth(now.Year, now.Month);

        // Financing transfers (debt principal hand-overs + repayments) are flagged IsTransfer:
        // they move real cash (counted below) but are NOT operating income/expense (excluded
        // from P&L). This matches every other report (balance-sheet, P&L, summary, AI stats).
        var txs = await _db.Transactions
            .Where(t => t.UserId == userId)
            .Select(t => new { t.Id, t.Type, t.Currency, t.AmountMinor, t.OccurredAt, t.CategoryId, CategoryName = t.Category != null ? t.Category.NameKh : null, t.IsTransfer })
            .ToListAsync(ct);

        var debts = await _db.Debts
            .Include(d => d.Payments)
            .Where(d => d.UserId == userId && d.Status != DebtStatus.Cancelled)
            .ToListAsync(ct);

        var budgets = await _db.Budgets
            .Include(b => b.Category)
            .Where(b => b.UserId == userId && b.Month == budgetMonth)
            .ToListAsync(ct);

        // Prefer the user's configured USD→KHR rate; fall back to config, then 4100.
        var userRate = await _db.Users.Where(u => u.Id == userId)
            .Select(u => (decimal?)u.UsdToKhrRate).FirstOrDefaultAsync(ct);
        var rate = userRate is > 0 ? userRate.Value
            : (decimal.TryParse(_config["Telegram:UsdToKhrRate"], out var r) && r > 0 ? r : 4100m);

        var currencies = new SortedSet<string>(StringComparer.Ordinal);
        foreach (var t in txs) currencies.Add(t.Currency);
        foreach (var d in debts) currencies.Add(d.Currency);
        if (currencies.Count == 0) currencies.Add("KHR");

        var blocks = new List<CurrencyReportDto>();
        var netWorthByCurrency = new List<(string Currency, long NetWorthMinor)>();
        foreach (var cur in currencies)
        {
            var curTxs = txs.Where(t => t.Currency == cur).ToList();
            // Operating P&L excludes financing transfers (lending isn't expense, collecting isn't income).
            var op = curTxs.Where(t => !t.IsTransfer).ToList();
            var monthIncome = op.Where(t => t.Type == TransactionType.Income && t.OccurredAt >= monthStart && t.OccurredAt < monthEnd).Sum(t => t.AmountMinor);
            var monthExpense = op.Where(t => t.Type == TransactionType.Expense && t.OccurredAt >= monthStart && t.OccurredAt < monthEnd).Sum(t => t.AmountMinor);
            // Cash = ALL transactions incl. transfers — the principal hand-over already moved
            // real cash (lend = cash out, repay/collect = cash in).
            var cashIn = curTxs.Where(t => t.Type == TransactionType.Income).Sum(t => t.AmountMinor);
            var cashOut = curTxs.Where(t => t.Type == TransactionType.Expense).Sum(t => t.AmountMinor);

            long receivable = 0, payable = 0, collected = 0, accruedPenalty = 0;
            var ar = new long[5];
            var ap = new long[5];
            foreach (var d in debts.Where(d => d.Currency == cur))
            {
                var approved = d.Payments.Where(p => p.VerificationStatus == PaymentVerificationStatus.Approved).Sum(p => p.AmountMinor);
                var remaining = Math.Max(0, d.PrincipalMinor - approved);
                var b = AgeBucket(d.DueDate, now);
                if (d.Direction == DebtDirection.Receivable)
                {
                    collected += approved;
                    if (remaining > 0 && d.Status != DebtStatus.Paid)
                    {
                        receivable += remaining; ar[b] += remaining;
                        // Accrued penalty = remaining × rate/week × weeks overdue (info only).
                        if (d.PenaltyRate > 0 && d.DueDate is { } due && due.Date < now.Date)
                        {
                            var weeks = (now.Date - due.Date).Days / 7m;
                            accruedPenalty += (long)Math.Round(remaining * d.PenaltyRate * weeks, MidpointRounding.AwayFromZero);
                        }
                    }
                }
                else if (remaining > 0 && d.Status != DebtStatus.Paid)
                {
                    payable += remaining; ap[b] += remaining;
                }
            }
            var overdueReceivable = ar[1] + ar[2] + ar[3] + ar[4];

            // Real cash balance (transfers already reflect debt hand-overs/repayments).
            var cash = MoneyMath.CashBalance(new[] { (true, cashIn), (false, cashOut) });
            var netWorth = MoneyMath.NetWorth(cash, receivable, payable);
            netWorthByCurrency.Add((cur, netWorth));

            // Month operating expense by category, joined with this month's budgets.
            var catSpend = op
                .Where(t => t.Type == TransactionType.Expense && t.OccurredAt >= monthStart && t.OccurredAt < monthEnd)
                .GroupBy(t => new { t.CategoryId, Name = t.CategoryName ?? "ផ្សេងៗ" })
                .Select(g => new { g.Key.CategoryId, g.Key.Name, Spent = g.Sum(t => t.AmountMinor) })
                .ToList();
            var byCategory = catSpend
                .Select(c => new CategoryBudgetDto(
                    c.Name, c.Spent,
                    budgets.FirstOrDefault(bg => bg.CategoryId == c.CategoryId && bg.Currency == cur)?.AmountMinor ?? 0))
                .OrderByDescending(c => c.SpentMinor)
                .ToList();

            blocks.Add(new CurrencyReportDto(
                cur, cash, receivable, payable, netWorth,
                new AgingDto(ar[0], ar[1], ar[2], ar[3], ar[4]),
                new AgingDto(ap[0], ap[1], ap[2], ap[3], ap[4]),
                monthIncome, monthExpense, monthIncome - monthExpense,
                collected, overdueReceivable, accruedPenalty, byCategory));
        }

        var combinedKhr = TrendAnalytics.CombineNetWorthKhr(netWorthByCurrency, rate);
        return Ok(new FinancialReportDto(blocks, generatedAt, combinedKhr, rate));
    }

    /// <summary>
    /// Trailing monthly income/expense series per currency (default 6 months, 1–24).
    /// Operating only — financing transfers are excluded, matching the P&amp;L and summary.
    /// Each currency's series is zero-filled across the whole window so the chart is continuous.
    /// </summary>
    [HttpGet("trends")]
    public async Task<ActionResult<TrendsDto>> Trends([FromQuery] int months = 6, CancellationToken ct = default)
    {
        var userId = GetUserId();
        var now = DateTime.UtcNow;
        var localNow = FinanceCalendar.ToLocal(now);
        months = Math.Clamp(months, 1, 24);
        var firstLocalMonth = new DateTime(localNow.Year, localNow.Month, 1).AddMonths(-(months - 1));
        var (firstMonth, _) = FinanceCalendar.MonthRangeUtc(firstLocalMonth.Year, firstLocalMonth.Month);

        var rows = await _db.Transactions
            .Where(t => t.UserId == userId && t.OccurredAt >= firstMonth)
            .Select(t => new { t.Type, t.Currency, t.AmountMinor, t.OccurredAt, t.IsTransfer })
            .ToListAsync(ct);

        var lite = rows.Select(r => new TrendAnalytics.TxLite(r.Type, r.Currency, r.AmountMinor, r.OccurredAt, r.IsTransfer));
        var trends = TrendAnalytics.BuildTrends(lite, now, months);

        var dto = new TrendsDto(trends
            .Select(c => new CurrencyTrendDto(
                c.Currency,
                c.Months.Select(m => new TrendPointDto(m.Month, m.IncomeMinor, m.ExpenseMinor)).ToList()))
            .ToList());
        return Ok(dto);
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
}
