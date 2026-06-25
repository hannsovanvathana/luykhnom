using LuyKnhom.Api.Auth;
using LuyKnhom.Api.Data;
using LuyKnhom.Api.Entities;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace LuyKnhom.Api.Controllers;

public record CategoryDto(long Id, string NameKh, string NameEn, TransactionType Type, string? Icon);

[ApiController]
[Authorize]
[Route("api/categories")]
public class CategoriesController : ControllerBase
{
    private readonly AppDbContext _db;
    public CategoriesController(AppDbContext db) => _db = db;

    /// <summary>System-default + the user's own categories, optionally filtered by type.</summary>
    [HttpGet]
    public async Task<ActionResult<IReadOnlyList<CategoryDto>>> List([FromQuery] TransactionType? type)
    {
        var userId = User.GetUserId();
        var q = _db.Categories.Where(c => c.UserId == null || c.UserId == userId);
        if (type is { } t) q = q.Where(c => c.Type == t);
        var rows = await q
            .OrderBy(c => c.Type).ThenBy(c => c.Id)
            .Select(c => new CategoryDto(c.Id, c.NameKh, c.NameEn, c.Type, c.Icon))
            .ToListAsync();
        return Ok(rows);
    }
}
