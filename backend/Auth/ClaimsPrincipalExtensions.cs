using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;

namespace LuyKnhom.Api.Auth;

public static class ClaimsPrincipalExtensions
{
    /// <summary>The authenticated user's id from the "sub" claim.</summary>
    public static long GetUserId(this ClaimsPrincipal principal)
    {
        var sub = principal.FindFirstValue(JwtRegisteredClaimNames.Sub)
                  ?? principal.FindFirstValue(ClaimTypes.NameIdentifier);
        if (long.TryParse(sub, out var id)) return id;
        throw new UnauthorizedAccessException("No user id in token");
    }
}
