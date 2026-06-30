using LuyKnhom.Api.Auth;
using LuyKnhom.Api.Data;
using LuyKnhom.Api.Dtos;
using LuyKnhom.Api.Entities;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace LuyKnhom.Api.Controllers;

[ApiController]
[Route("api/auth")]
public class AuthController : ControllerBase
{
    private readonly AppDbContext _db;
    private readonly TelegramInitDataValidator _validator;
    private readonly IJwtIssuer _jwt;
    private readonly ILogger<AuthController> _log;

    public AuthController(AppDbContext db, TelegramInitDataValidator validator, IJwtIssuer jwt,
        ILogger<AuthController> log)
    {
        _db = db;
        _validator = validator;
        _jwt = jwt;
        _log = log;
    }

    /// <summary>Validate Telegram initData, upsert the User, return a JWT.</summary>
    [HttpPost("telegram")]
    public async Task<ActionResult<AuthResponse>> Telegram([FromBody] TelegramLoginRequest req)
    {
        var result = _validator.Validate(req.InitData);
        if (!result.IsValid || result.User is null)
        {
            _log.LogWarning("Telegram login rejected: {Error}. initData length={Len}",
                result.Error, req.InitData?.Length ?? 0);
            return Unauthorized(new { error = result.Error });
        }

        var tg = result.User;
        var user = await _db.Users.FirstOrDefaultAsync(u => u.TelegramUserId == tg.Id);
        if (user is null)
        {
            user = new User
            {
                TelegramUserId = tg.Id,
                DisplayName = tg.DisplayName,
                Username = tg.Username,
                LanguageCode = tg.LanguageCode
            };
            _db.Users.Add(user);
            await _db.SaveChangesAsync();

            // Seed default Khmer categories for the new user.
            _db.Categories.AddRange(CategorySeeder.ForUser(user.Id));
            await _db.SaveChangesAsync();
        }
        else
        {
            // Keep profile fresh.
            user.DisplayName = tg.DisplayName;
            user.Username = tg.Username;
            user.LanguageCode = tg.LanguageCode;
            await _db.SaveChangesAsync();
        }

        var token = _jwt.Issue(user);
        return Ok(new AuthResponse(token,
            new UserDto(user.Id, user.DisplayName, user.Username, user.BakongAccountId, user.RoastMode, user.XP, user.Level, user.UsdToKhrRate)));
    }
}
