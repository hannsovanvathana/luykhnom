namespace LuyKnhom.Api.Entities;

/// <summary>
/// Per-user settings for daily features (presets, digest time, daily limit, etc.).
/// One row per user.
/// </summary>
public class UserPreference
{
    public long UserId { get; set; }
    public User User { get; set; } = null!;

    /// <summary>JSON array of preset buttons shown in Telegram and mini-app.
    /// Default example: [{"label":"កាហ្វេ","amount":4000,"currency":"KHR"}, ...]</summary>
    public string? DailyPresetsJson { get; set; }

    /// <summary>Soft daily spending limit in minor units (same currency as DefaultCurrency).</summary>
    public long? DailyLimitMinor { get; set; }

    /// <summary>Hour (0-23) when the evening digest should be sent. Default 21 (9pm).</summary>
    public int DigestHour { get; set; } = 21;

    /// <summary>Whether the user wants to receive the daily digest at all.</summary>
    public bool EnableDailyDigest { get; set; } = true;

    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;
}