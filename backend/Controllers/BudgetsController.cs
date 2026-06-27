using LuyKnhom.Api.Data;
using LuyKnhom.Api.Entities;
using LuyKnhom.Api.Services;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using System.Security.Claims;

namespace LuyKnhom.Api.Controllers;

[ApiController]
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
        var targetMonth = DateTime.Parse(month).ToUniversalTime().Date;
        var nextMonth = targetMonth.AddMonths(1);

        var budgets = await _db.Budgets
            .Include(b => b.Category)
            .Where(b => b.UserId == userId && b.Month == targetMonth)
            .ToListAsync();

        var spending = await _db.Transactions
            .Where(t => t.UserId == userId && t.Type == TransactionType.Expense && t.OccurredAt >= targetMonth && t.OccurredAt < nextMonth)
            .GroupBy(t => t.CategoryId)
            .Select(g => new { CategoryId = g.Key, Spent = g.Sum(t => t.AmountMinor) })
            .ToDictionaryAsync(g => g.CategoryId ?? 0, g => g.Spent);

        return Ok(budgets.Select(b => new {
            b.Id,
            b.CategoryId,
            CategoryName = b.Category.NameKh,
            b.AmountMinor,
            b.Currency,
            SpentAmountMinor = spending.GetValueOrDefault(b.CategoryId, 0)
        }));
    }

    [HttpPost]
    public async Task<IActionResult> SaveBudget([FromBody] SaveBudgetDto dto)
    {
        var userId = GetUserId();
        var targetMonth = DateTime.Parse(dto.Month).ToUniversalTime().Date;

        var existing = await _db.Budgets
            .FirstOrDefaultAsync(b => b.UserId == userId && b.Month == targetMonth && b.CategoryId == dto.CategoryId);

        if (existing is not null)
        {
            existing.AmountMinor = dto.AmountMinor;
            existing.Currency = dto.Currency;
        }
        else
        {
            _db.Budgets.Add(new Budget
            {
                UserId = userId,
                CategoryId = dto.CategoryId,
                AmountMinor = dto.AmountMinor,
                Currency = dto.Currency,
                Month = targetMonth
            });
        }

        await _db.SaveChangesAsync();
        return Ok(new { success = true });
    }
}

public class SaveBudgetDto
{
    public long CategoryId { get; set; }
    public long AmountMinor { get; set; }
    public string Currency { get; set; } = "KHR";
    public string Month { get; set; } = null!;
}
