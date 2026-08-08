using LuyKnhom.Api.Data;
using LuyKnhom.Api.Entities;
using LuyKnhom.Api.Services;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;

namespace LuyKnhom.Api.Controllers;

[ApiController]
[Authorize]
[Route("api/[controller]")]
public class BudgetsController : ControllerBase
{
    private readonly AppDbContext _db;

    public BudgetsController(AppDbContext db)
    {
        _db = db;
    }

    private long GetUserId()
    {
        var idClaim = User.FindFirst(ClaimTypes.NameIdentifier)?.Value;
        return long.Parse(idClaim ?? "0");
    }

    [HttpGet]
    public async Task<IActionResult> GetBudgets([FromQuery] string month)
    {
        var userId = GetUserId();
        if (!TryParseMonth(month, out var targetMonth))
            return BadRequest(new { error = "Month must use YYYY-MM format" });
        var (monthStart, nextMonth) = FinanceCalendar.MonthRangeUtc(targetMonth.Year, targetMonth.Month);

        var budgets = await _db.Budgets
            .Include(b => b.Category)
            .Where(b => b.UserId == userId && b.Month == targetMonth)
            .ToListAsync();

        var spending = await _db.Transactions
            .Where(t => t.UserId == userId && t.Type == TransactionType.Expense && !t.IsTransfer
                && t.OccurredAt >= monthStart && t.OccurredAt < nextMonth)
            .GroupBy(t => new { t.CategoryId, t.Currency })
            .Select(g => new { g.Key.CategoryId, g.Key.Currency, Spent = g.Sum(t => t.AmountMinor) })
            .ToListAsync();

        return Ok(budgets.Select(b => new {
            b.Id,
            b.CategoryId,
            CategoryName = b.Category.NameKh,
            b.AmountMinor,
            b.Currency,
            SpentAmountMinor = spending.FirstOrDefault(s =>
                s.CategoryId == b.CategoryId && s.Currency == b.Currency)?.Spent ?? 0
        }));
    }

    [HttpPost]
    public async Task<IActionResult> SaveBudget([FromBody] SaveBudgetDto dto)
    {
        var userId = GetUserId();
        if (!TryParseMonth(dto.Month, out var targetMonth))
            return BadRequest(new { error = "Month must use YYYY-MM format" });
        var currency = CurrencyRules.Normalize(dto.Currency);
        if (!CurrencyRules.IsSupported(currency))
            return BadRequest(new { error = "Currency must be KHR or USD" });
        if (dto.AmountMinor <= 0)
            return BadRequest(new { error = "Budget amount must be positive" });
        var validCategory = await _db.Categories.AnyAsync(c => c.Id == dto.CategoryId
            && (c.UserId == null || c.UserId == userId) && c.Type == TransactionType.Expense);
        if (!validCategory)
            return BadRequest(new { error = "Invalid expense category" });

        var existing = await _db.Budgets
            .FirstOrDefaultAsync(b => b.UserId == userId && b.Month == targetMonth && b.CategoryId == dto.CategoryId);

        if (existing is not null)
        {
            existing.AmountMinor = dto.AmountMinor;
            existing.Currency = currency;
        }
        else
        {
            _db.Budgets.Add(new Budget
            {
                UserId = userId,
                CategoryId = dto.CategoryId,
                AmountMinor = dto.AmountMinor,
                Currency = currency,
                Month = targetMonth
            });
        }

        await _db.SaveChangesAsync();
        return Ok(new { success = true });
    }

    private static bool TryParseMonth(string? value, out DateTime month)
    {
        month = default;
        if (string.IsNullOrWhiteSpace(value) ||
            !DateTime.TryParseExact(value, ["yyyy-MM", "yyyy-MM-dd"],
                System.Globalization.CultureInfo.InvariantCulture,
                System.Globalization.DateTimeStyles.None, out var parsed)) return false;
        month = DateTime.SpecifyKind(new DateTime(parsed.Year, parsed.Month, 1), DateTimeKind.Utc);
        return true;
    }
}

public class SaveBudgetDto
{
    public long CategoryId { get; set; }
    public long AmountMinor { get; set; }
    public string Currency { get; set; } = "KHR";
    public string Month { get; set; } = null!;
}
