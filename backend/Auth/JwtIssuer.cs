using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using System.Text;
using LuyKnhom.Api.Entities;
using Microsoft.Extensions.Options;
using Microsoft.IdentityModel.Tokens;

namespace LuyKnhom.Api.Auth;

public interface IJwtIssuer
{
    string Issue(User user);
}

public class JwtIssuer : IJwtIssuer
{
    private readonly JwtOptions _options;

    public JwtIssuer(IOptions<JwtOptions> options) => _options = options.Value;

    public string Issue(User user)
    {
        var creds = new SigningCredentials(
            new SymmetricSecurityKey(Encoding.UTF8.GetBytes(_options.Key)),
            SecurityAlgorithms.HmacSha256);

        var claims = new List<Claim>
        {
            new(JwtRegisteredClaimNames.Sub, user.Id.ToString()),
            new("displayName", user.DisplayName),
            new(JwtRegisteredClaimNames.Jti, Guid.NewGuid().ToString())
        };
        if (user.TelegramUserId is { } tg)
            claims.Add(new Claim("tgId", tg.ToString()));

        var token = new JwtSecurityToken(
            issuer: _options.Issuer,
            audience: _options.Audience,
            claims: claims,
            notBefore: DateTime.UtcNow,
            expires: DateTime.UtcNow.AddMinutes(_options.LifetimeMinutes),
            signingCredentials: creds);

        return new JwtSecurityTokenHandler().WriteToken(token);
    }
}
