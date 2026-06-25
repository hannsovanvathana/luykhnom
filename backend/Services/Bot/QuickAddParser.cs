using System.Text.RegularExpressions;

namespace LuyKnhom.Api.Services.Bot;

public record QuickAdd(string Keyword, long AmountMinor);

/// <summary>
/// Parses a plain message like "កាហ្វេ 5000" into a category keyword + KHR amount.
/// Amount may be written with k/ដ suffix (5k = 5000). Currency assumed KHR (whole riel).
/// </summary>
public static class QuickAddParser
{
    private static readonly Regex Number = new(@"(\d[\d,\.]*)\s*([kK]?)", RegexOptions.Compiled);

    public static QuickAdd? Parse(string? text)
    {
        if (string.IsNullOrWhiteSpace(text)) return null;
        text = text.Trim();

        var m = Number.Match(text);
        if (!m.Success) return null;

        var digits = m.Groups[1].Value.Replace(",", "").Replace(".", "");
        if (!long.TryParse(digits, out var amount) || amount <= 0) return null;
        if (m.Groups[2].Value.Equals("k", StringComparison.OrdinalIgnoreCase))
            amount *= 1000;

        // Everything that isn't the number is the category keyword.
        var keyword = (text[..m.Index] + text[(m.Index + m.Length)..]).Trim();
        return new QuickAdd(keyword, amount);
    }
}
