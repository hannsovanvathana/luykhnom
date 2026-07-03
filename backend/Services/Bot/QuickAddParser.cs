using System.Globalization;
using System.Text.RegularExpressions;
using LuyKnhom.Api.Entities;

namespace LuyKnhom.Api.Services.Bot;

/// <summary>Parsed quick-add message: category keyword + amount + currency + type.
/// <paramref name="IsGoal"/> marks a savings-goal intent (e.g. "ចង់សន្សំទិញឡាន ៥០០ដុល្លារ");
/// when true, <paramref name="Type"/> is left as a sensible default and callers create a Goal instead.</summary>
public record QuickAdd(string Keyword, long AmountMinor, string Currency, TransactionType Type, List<string>? SharedWith = null, bool IsGoal = false,
    string? Category = null); // Category = AI-suggested name from the user's own list (receipt parser only)

/// <summary>
/// Parses a plain message like "កាហ្វេ 5000", "+50000 ប្រាក់ខែ" or "$3.50 lunch"
/// into a keyword + amount (minor units) + currency + income/expense type.
/// Rule-based and pure — no DB, no AI. Accepts "keyword amount" or "amount keyword".
/// </summary>
public static class QuickAddParser
{
    // First number in the text: digits with optional thousands commas, optional
    // decimal part, optional trailing k/K (thousands). e.g. 5000  5k  5.5k  12,500  3.50
    private static readonly Regex Number =
        new(@"\d[\d,]*(?:\.\d+)?\s*[kK]?", RegexOptions.Compiled);

    private static readonly string[] IncomeWords =
        { "ប្រាក់ខែ", "បៀវត្ស", "ចំណូល", "ប្រាក់ចូល", "salary", "income", "លក់", "sale" };
    private static readonly string[] UsdWords = { "$", "usd", "dollar", "dollars", "ដុល្លារ" };

    public static QuickAdd? Parse(string? text)
    {
        if (string.IsNullOrWhiteSpace(text)) return null;
        text = text.Trim();

        var m = Number.Match(text);
        if (!m.Success) return null;

        var token = m.Value.Trim();
        var hasK = token.EndsWith("k", StringComparison.OrdinalIgnoreCase);
        var numeric = token.TrimEnd('k', 'K').Trim().Replace(",", "");
        if (!decimal.TryParse(numeric, NumberStyles.Number, CultureInfo.InvariantCulture, out var value) || value <= 0)
            return null;
        if (hasK) value *= 1000m;

        // Keyword = everything except the matched number token.
        var keyword = (text[..m.Index] + text[(m.Index + m.Length)..]).Trim();
        var lower = text.ToLowerInvariant();

        // Currency: USD if the text carries a $/usd/ដុល្លារ marker, else KHR.
        var currency = UsdWords.Any(w => lower.Contains(w)) ? "USD" : "KHR";

        // Type: explicit +/- wins; otherwise an income keyword; else expense.
        TransactionType type;
        if (text.StartsWith('+')) type = TransactionType.Income;
        else if (text.StartsWith('-')) type = TransactionType.Expense;
        else
        {
            var kw = keyword.ToLowerInvariant();
            type = IncomeWords.Any(w => kw.Contains(w)) ? TransactionType.Income : TransactionType.Expense;
        }

        // Minor units: USD → cents; KHR → whole riel (decimals rounded away).
        long amountMinor = currency == "USD"
            ? (long)Math.Round(value * 100m, MidpointRounding.AwayFromZero)
            : (long)Math.Round(value, MidpointRounding.AwayFromZero);
        if (amountMinor <= 0) return null;

        var sharedWith = new List<string>();
        var keywordClean = keyword;
        
        // Match "with Name1 and Name2" or "ជាមួយ ឈ្មោះ១"
        var withMatch = Regex.Match(keyword, @"(?i)(with|ជាមួយ)\s+(.+)$");
        if (withMatch.Success)
        {
            keywordClean = keyword[..withMatch.Index].Trim();
            var namesText = withMatch.Groups[2].Value;
            // Split by comma or "and" or "និង"
            var names = Regex.Split(namesText, @"(?i)(\s+and\s+|\s*,\s*|\s+និង\s+)");
            foreach (var n in names)
            {
                var trimmed = n.Trim();
                if (trimmed.Length > 0 && !Regex.IsMatch(trimmed, @"(?i)^(and|និង|,)$"))
                {
                    sharedWith.Add(trimmed);
                }
            }
        }

        return new QuickAdd(CleanKeyword(keywordClean), amountMinor, currency, type, sharedWith.Count > 0 ? sharedWith : null);
    }

    private static readonly string[] FillerWords = 
    { 
        "i spent", "spent", "bought", "paid", "for", "on", "my", "the", "a", "an",
        "ខ្ញុំទិញ", "ទិញ", "ចំណាយ", "អស់", "ថ្លៃ", "ឲ្យ", "ឱ្យ", "បាន", "លើ"
    };

    /// <summary>Strip the sign, currency symbols, and conversational filler words.</summary>
    private static string CleanKeyword(string keyword)
    {
        var kw = keyword.Trim().Trim('+', '-').Trim();
        kw = kw.Replace("$", "").Replace("៛", "");

        // Remove filler words (case insensitive, whole word matching for English, substring for Khmer since it has no spaces)
        var lower = kw.ToLowerInvariant();
        foreach (var filler in FillerWords)
        {
            if (filler.All(c => c > 127)) // basic check if it's Khmer/Unicode
            {
                kw = Regex.Replace(kw, filler, "", RegexOptions.IgnoreCase);
            }
            else
            {
                kw = Regex.Replace(kw, $@"\b{filler}\b", "", RegexOptions.IgnoreCase);
            }
        }

        // Clean up any extra spaces left behind
        kw = Regex.Replace(kw, @"\s+", " ");
        
        return kw.Trim();
    }
}
