namespace LuyKnhom.Api.Auth;

public class TelegramOptions
{
    public const string SectionName = "Telegram";

    public string BotToken { get; set; } = string.Empty;

    /// <summary>Max allowed age of initData auth_date, in seconds.</summary>
    public int AuthDateMaxAgeSeconds { get; set; } = 86400; // 24h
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
