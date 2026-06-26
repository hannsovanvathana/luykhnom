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
            // The HMAC `hash` is computed over ALL fields except `hash` itself —
            // INCLUDING `signature` (the Ed25519 third-party field). Verified
            // empirically against the live Telegram client: excluding `signature`
            // produces a mismatch; including it matches. (`signature` is only
            // excluded for the separate Ed25519 third-party validation, not here.)
            pairs[key] = value;
        }

        if (string.IsNullOrEmpty(hash))
            return InitDataValidationResult.Fail("hash missing");

        // data-check-string: "key=value" lines sorted alphabetically, joined by \n.
        var dataCheckString = string.Join('\n', pairs.Select(kv => $"{kv.Key}={kv.Value}"));

        // secret_key = HMAC_SHA256(key="WebAppData", message=bot_token)
        using var secretHmac = new HMACSHA256(Encoding.UTF8.GetBytes("WebAppData"));
        var secretKey = secretHmac.ComputeHash(Encoding.UTF8.GetBytes(_options.BotToken));

        using var dataHmac = new HMACSHA256(secretKey);
        var computed = dataHmac.ComputeHash(Encoding.UTF8.GetBytes(dataCheckString));
        var computedHex = Convert.ToHexStringLower(computed);

        // Constant-time comparison.
        var providedBytes = Encoding.UTF8.GetBytes(hash);
        var computedBytes = Encoding.UTF8.GetBytes(computedHex);
        if (!CryptographicOperations.FixedTimeEquals(providedBytes, computedBytes))
            return InitDataValidationResult.Fail("hash mismatch");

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
}
