using LuyKnhom.Api.Auth;
using LuyKnhom.Api.Data;
using LuyKnhom.Api.Dtos;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace LuyKnhom.Api.Controllers;

[ApiController]
[Authorize]
[Route("api/me")]
public class MeController : ControllerBase
{
    private readonly AppDbContext _db;

    public MeController(AppDbContext db) => _db = db;

    /// <summary>The current authenticated user.</summary>
    [HttpGet]
    public async Task<ActionResult<UserDto>> Get()
    {
        var userId = User.GetUserId();
        var user = await _db.Users.FindAsync(userId);
        if (user is null) return NotFound();
        return Ok(ToDto(user));
    }

    /// <summary>Set the user's Bakong account id (name@bank) used for KHQR.</summary>
    [HttpPut("bakong-account")]
    public async Task<ActionResult<UserDto>> SetBakongAccount([FromBody] SetBakongAccountDto dto)
    {
        var user = await _db.Users.FindAsync(User.GetUserId());
        if (user is null) return NotFound();
        if (string.IsNullOrWhiteSpace(dto.BakongAccountId))
            return BadRequest(new { error = "BakongAccountId is required" });
        user.BakongAccountId = dto.BakongAccountId.Trim();
        await _db.SaveChangesAsync();
        return Ok(ToDto(user));
    }

    /// <summary>Set the user's USD→KHR exchange rate (1 USD = N KHR).</summary>
    [HttpPut("exchange-rate")]
    public async Task<ActionResult<UserDto>> SetExchangeRate([FromBody] SetExchangeRateDto dto)
    {
        var user = await _db.Users.FindAsync(User.GetUserId());
        if (user is null) return NotFound();
        // Sanity bounds: a 1 USD → N KHR rate well outside [1000, 100000] is a typo.
        if (dto.UsdToKhrRate < 1000m || dto.UsdToKhrRate > 100000m)
            return BadRequest(new { error = "អត្រាប្ដូរប្រាក់ត្រូវនៅចន្លោះ 1000 និង 100000" });
        user.UsdToKhrRate = decimal.Round(dto.UsdToKhrRate, 6);
        await _db.SaveChangesAsync();
        return Ok(ToDto(user));
    }

    [HttpPost("toggle-roast")]
    public async Task<ActionResult<UserDto>> ToggleRoastMode()
    {
        var user = await _db.Users.FindAsync(User.GetUserId());
        if (user is null) return NotFound();
        user.RoastMode = !user.RoastMode;
        await _db.SaveChangesAsync();
        return Ok(ToDto(user));
    }

    private static UserDto ToDto(Entities.User u) =>
        new(u.Id, u.DisplayName, u.Username, u.BakongAccountId, u.RoastMode, u.XP, u.Level, u.UsdToKhrRate);
}
