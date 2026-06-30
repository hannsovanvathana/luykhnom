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
        return Ok(new UserDto(user.Id, user.DisplayName, user.Username, user.BakongAccountId, user.RoastMode, user.XP, user.Level));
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
        return Ok(new UserDto(user.Id, user.DisplayName, user.Username, user.BakongAccountId, user.RoastMode, user.XP, user.Level));
    }

    [HttpPost("toggle-roast")]
    public async Task<ActionResult<UserDto>> ToggleRoastMode()
    {
        var user = await _db.Users.FindAsync(User.GetUserId());
        if (user is null) return NotFound();
        user.RoastMode = !user.RoastMode;
        await _db.SaveChangesAsync();
        return Ok(new UserDto(user.Id, user.DisplayName, user.Username, user.BakongAccountId, user.RoastMode, user.XP, user.Level));
    }
}
