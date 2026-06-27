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
