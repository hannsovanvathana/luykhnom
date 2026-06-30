using System.Globalization;

namespace LuyKnhom.Api.Services.Bot;

/// <summary>
/// Shared helpers for bot messages. We standardize all parsed-mode sends on HTML
/// (<see cref="Telegram.Bot.Types.Enums.ParseMode.Html"/>) because it's robust — only
/// &lt;, &gt;, &amp; are special, unlike Markdown which breaks on stray * _ ( [ that
/// commonly appear inside Khmer keywords, merchant names, and notes.
/// </summary>
public static class BotText
{
    /// <summary>HTML-escape a user-supplied value before interpolating it into an HTML-parsed message.</summary>
    public static string Esc(string? s)
    {
        if (string.IsNullOrEmpty(s)) return "";
        return s.Replace("&", "&amp;").Replace("<", "&lt;").Replace(">", "&gt;");
    }

    /// <summary>Pretty-print minor units: KHR = whole riel «1,000៛», USD = cents «$1.00».</summary>
    public static string FormatMinor(long minor, string currency) =>
        string.Equals(currency, "USD", StringComparison.OrdinalIgnoreCase)
            ? "$" + (minor / 100m).ToString("N2", CultureInfo.InvariantCulture)
            : minor.ToString("N0", CultureInfo.InvariantCulture) + "៛";
}
