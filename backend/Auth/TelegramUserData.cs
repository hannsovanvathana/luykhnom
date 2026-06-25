using System.Text.Json.Serialization;

namespace LuyKnhom.Api.Auth;

/// <summary>The "user" object embedded in Telegram WebApp initData.</summary>
public class TelegramUserData
{
    [JsonPropertyName("id")]
    public long Id { get; set; }

    [JsonPropertyName("first_name")]
    public string? FirstName { get; set; }

    [JsonPropertyName("last_name")]
    public string? LastName { get; set; }

    [JsonPropertyName("username")]
    public string? Username { get; set; }

    [JsonPropertyName("language_code")]
    public string? LanguageCode { get; set; }

    public string DisplayName =>
        string.Join(' ', new[] { FirstName, LastName }.Where(s => !string.IsNullOrWhiteSpace(s)))
            is { Length: > 0 } name
            ? name
            : Username ?? $"User {Id}";
}
