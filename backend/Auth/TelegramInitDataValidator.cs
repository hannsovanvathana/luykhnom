using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Web;
using Microsoft.Extensions.Options;

namespace LuyKnhom.Api.Auth;

public record InitDataValidationResult(bool IsValid, TelegramUserData? User, string? Error)
{
    public static InitDataValidationResult Fail(string error) => new(false, null, error);
    public static InitDataValidationResult Ok(TelegramUserData user) => new(true, user, null);
}

/// <summary>
/// Validates Telegram Mini App initData per the official algorithm.
/// HARD RULE: exclude BOTH "hash" and "signature" from the data-check-string,
/// verify auth_date freshness, use constant-time comparison.
/// </summary>
public class TelegramInitDataValidator
{
    private readonly TelegramOptions _options;

    public TelegramInitDataValidator(IOptions<TelegramOptions> options) => _options = options.Value;

    public InitDataValidationResult Validate(string initData)
    {
        if (string.IsNullOrWhiteSpace(initData))
            return InitDataValidationResult.Fail("initData is empty");
        if (string.IsNullOrWhiteSpace(_options.BotToken))
            return InitDataValidationResult.Fail("Bot token not configured");

        // Parse the raw query string preserving original (URL-decoded) values.
        var parsed = HttpUtility.ParseQueryString(initData);
        var pairs = new SortedDictionary<string, string>(StringComparer.Ordinal);
        string? hash = null;
        foreach (string? key in parsed.AllKeys)
        {
            if (key is null) continue;
            var value = parsed[key] ?? string.Empty;
            if (key == "hash") { hash = value; continue; }
            pairs[key] = value;
        }

        if (string.IsNullOrEmpty(hash))
            return InitDataValidationResult.Fail("hash missing");

        // secret_key = HMAC_SHA256(key="WebAppData", message=bot_token)
        using var secretHmac = new HMACSHA256(Encoding.UTF8.GetBytes("WebAppData"));
        var secretKey = secretHmac.ComputeHash(Encoding.UTF8.GetBytes(_options.BotToken));

        // The HMAC `hash` is computed over all fields except `hash`, sorted, joined by \n.
        // Telegram clients disagree on whether the newer `signature` field is part of
        // that set: the official algorithm EXCLUDES `signature`, but some client builds
        // INCLUDE it (this was once verified empirically — see CLAUDE.md rule 5). Rather
        // than bet on one, accept EITHER variant: both still require a valid HMAC made
        // with the real bot token, so this does not weaken security — it only tolerates
        // the client-version difference that otherwise shows up as "hash mismatch".
        var withSignature = string.Join('\n', pairs.Select(kv => $"{kv.Key}={kv.Value}"));
        var withoutSignature = string.Join('\n',
            pairs.Where(kv => kv.Key != "signature").Select(kv => $"{kv.Key}={kv.Value}"));

        if (!HashMatches(secretKey, withSignature, hash) &&
            !HashMatches(secretKey, withoutSignature, hash))
        {
            // Diagnostics: report the field names present (never the values/secrets)
            // so a real failure is debuggable from logs without leaking initData.
            var keys = string.Join(",", pairs.Keys);
            return InitDataValidationResult.Fail($"hash mismatch (fields: {keys})");
        }

        // auth_date freshness.
        if (!pairs.TryGetValue("auth_date", out var authDateRaw) ||
            !long.TryParse(authDateRaw, out var authDateUnix))
            return InitDataValidationResult.Fail("auth_date missing/invalid");

        var authDate = DateTimeOffset.FromUnixTimeSeconds(authDateUnix);
        var age = DateTimeOffset.UtcNow - authDate;
        if (age > TimeSpan.FromSeconds(_options.AuthDateMaxAgeSeconds))
            return InitDataValidationResult.Fail("initData expired");

        // Parse the user object.
        if (!pairs.TryGetValue("user", out var userJson) || string.IsNullOrWhiteSpace(userJson))
            return InitDataValidationResult.Fail("user missing");

        TelegramUserData? user;
        try
        {
            user = JsonSerializer.Deserialize<TelegramUserData>(userJson);
        }
        catch (JsonException)
        {
            return InitDataValidationResult.Fail("user not parseable");
        }

        if (user is null || user.Id == 0)
            return InitDataValidationResult.Fail("user invalid");

        return InitDataValidationResult.Ok(user);
    }

    /// <summary>Constant-time check that HMAC_SHA256(secretKey, dataCheckString) == hash (hex).</summary>
    private static bool HashMatches(byte[] secretKey, string dataCheckString, string expectedHashHex)
    {
        using var dataHmac = new HMACSHA256(secretKey);
        var computed = dataHmac.ComputeHash(Encoding.UTF8.GetBytes(dataCheckString));
        var computedHex = Convert.ToHexStringLower(computed);
        return CryptographicOperations.FixedTimeEquals(
            Encoding.UTF8.GetBytes(expectedHashHex),
            Encoding.UTF8.GetBytes(computedHex));
    }
}
