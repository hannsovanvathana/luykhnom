using System.Security.Cryptography;
using System.Text;

namespace LuyKnhom.Api.Services.Bot;

public interface IDebtLinkToken
{
    string Create(long debtId);
    bool IsValid(long debtId, string token);
}

/// <summary>Signs Telegram debt deep links so sequential database IDs are not bearer tokens.</summary>
public sealed class DebtLinkToken : IDebtLinkToken
{
    private readonly byte[] _key;

    public DebtLinkToken(IConfiguration configuration)
    {
        var secret = configuration["Jwt:Key"];
        if (string.IsNullOrWhiteSpace(secret))
            throw new InvalidOperationException("Jwt:Key is required for signed debt links");
        _key = SHA256.HashData(Encoding.UTF8.GetBytes(secret));
    }

    public string Create(long debtId) => Base64Url(Sign(debtId));

    public bool IsValid(long debtId, string token)
    {
        byte[] provided;
        try { provided = FromBase64Url(token); }
        catch (FormatException) { return false; }
        return CryptographicOperations.FixedTimeEquals(Sign(debtId), provided);
    }

    private byte[] Sign(long debtId)
    {
        using var hmac = new HMACSHA256(_key);
        return hmac.ComputeHash(Encoding.UTF8.GetBytes($"debt:{debtId}"))[..16];
    }

    private static string Base64Url(byte[] value) => Convert.ToBase64String(value)
        .TrimEnd('=').Replace('+', '-').Replace('/', '_');

    private static byte[] FromBase64Url(string value)
    {
        var padded = value.Replace('-', '+').Replace('_', '/');
        padded = padded.PadRight(padded.Length + ((4 - padded.Length % 4) % 4), '=');
        return Convert.FromBase64String(padded);
    }
}
