namespace LuyKnhom.Api.Services.Bot;

/// <summary>
/// Expands a quick-add keyword into search synonyms (Khmer + English), mirroring the
/// frontend category-icon keyword map so chat and the UI agree. The bot then matches
/// these synonyms against the user's category names. Pure, no DB.
/// </summary>
public static class QuickAddCategoryMatcher
{
    // (trigger words a user might type) → (synonyms to match against category names)
    private static readonly (string[] Triggers, string[] Synonyms)[] Map =
    {
        (new[] { "កាហ្វេ", "coffee", "ភេសជ្ជៈ", "តែ", "tea", "drink", "ភេសជ្ជ" },
            new[] { "កាហ្វេ", "ភេសជ្ជៈ", "drink", "coffee" }),
        (new[] { "ម្ហូប", "អាហារ", "food", "ញ៉ាំ", "បាយ", "lunch", "dinner", "breakfast" },
            new[] { "ម្ហូប", "អាហារ", "food" }),
        (new[] { "ឡាន", "ម៉ូតូ", "សាំង", "transport", "ដឹកជញ្ជូន", "fuel", "gas", "grab", "taxi", "tuk", "petrol" },
            new[] { "ដឹកជញ្ជូន", "transport" }),
        (new[] { "ទិញ", "ហាង", "shop", "store", "clothes", "សំលៀកបំពាក់" },
            new[] { "ទិញ", "ហាង", "shop" }),
        (new[] { "ផ្ទះ", "house", "home", "rent", "ជួល", "bill", "ភ្លើង", "វិក្កយបត្រ" },
            new[] { "ផ្ទះ", "home", "bill" }),
        (new[] { "សុខភាព", "health", "ពេទ្យ", "doctor", "medicine", "ថ្នាំ" },
            new[] { "សុខភាព", "health" }),
        (new[] { "កម្សាន្ត", "fun", "game", "movie", "entertain" },
            new[] { "កម្សាន្ត", "entertain" }),
        (new[] { "ប្រាក់ខែ", "salary", "បៀវត្ស" },
            new[] { "ប្រាក់ខែ", "salary" }),
        (new[] { "អំណោយ", "gift" },
            new[] { "អំណោយ", "gift" }),
    };

    /// <summary>Search synonyms for a keyword; falls back to the keyword itself.</summary>
    public static IReadOnlyList<string> Synonyms(string? keyword)
    {
        var kw = (keyword ?? string.Empty).ToLowerInvariant().Trim();
        if (kw.Length == 0) return Array.Empty<string>();
        foreach (var (triggers, synonyms) in Map)
            if (triggers.Any(t => kw.Contains(t) || t.Contains(kw)))
                return synonyms;
        return new[] { keyword!.Trim() };
    }
}
