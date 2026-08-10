namespace LuyKnhom.Api.Auth;

public class TelegramOptions
{
    public const string SectionName = "Telegram";

    public string BotToken { get; set; } = string.Empty;

    /// <summary>Bot username (e.g. "@luyknhombot"). Used to build t.me deep links.</summary>
    public string BotUsername { get; set; } = string.Empty;

    /// <summary>HTTPS URL to the Mini App. If unset, the bot still works
    /// — only the inline "Open app" button is hidden.</summary>
    public string MiniAppUrl { get; set; } = string.Empty;

    /// <summary>Max allowed age of initData auth_date, in seconds.</summary>
    public int AuthDateMaxAgeSeconds { get; set; } = 86400; // 24h

    /// <summary>USD→KHR rate snapshot stored on bot quick-add USD entries.
    /// Matches the frontend default; override in appsettings if needed.</summary>
    public decimal UsdToKhrRate { get; set; } = 4100m;

    /// <summary>
    /// Whether short-lived bot conversations should be deleted automatically.
    /// Disabled by default so confirmations, receipt results, and the user's own
    /// messages remain available as an audit trail.
    /// </summary>
    public bool AutoDeleteMessages { get; set; } = false;
}

public class JwtOptions
{
    public const string SectionName = "Jwt";

    public string Key { get; set; } = string.Empty;
    public string Issuer { get; set; } = "luy-knhom";
    public string Audience { get; set; } = "luy-knhom";

    /// <summary>Token lifetime in minutes.</summary>
    public int LifetimeMinutes { get; set; } = 60 * 24 * 30; // 30 days
}
