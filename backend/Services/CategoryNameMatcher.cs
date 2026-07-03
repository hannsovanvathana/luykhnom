using LuyKnhom.Api.Entities;

namespace LuyKnhom.Api.Services;

/// <summary>
/// Resolves an AI-suggested category name back to one of the user's real categories.
/// The AI is told to copy a name from the list verbatim, but models paraphrase —
/// so match exact (Khmer or English) first, then fall back to containment.
/// </summary>
public static class CategoryNameMatcher
{
    public static Category? Match(IReadOnlyList<Category> categories, string? suggestedName)
    {
        if (string.IsNullOrWhiteSpace(suggestedName)) return null;
        var name = suggestedName.Trim();

        return categories.FirstOrDefault(c =>
                   string.Equals(c.NameKh, name, StringComparison.OrdinalIgnoreCase) ||
                   string.Equals(c.NameEn, name, StringComparison.OrdinalIgnoreCase))
               ?? categories.FirstOrDefault(c =>
                   c.NameKh.Contains(name, StringComparison.OrdinalIgnoreCase) ||
                   name.Contains(c.NameKh, StringComparison.OrdinalIgnoreCase) ||
                   (!string.IsNullOrEmpty(c.NameEn) &&
                    (c.NameEn.Contains(name, StringComparison.OrdinalIgnoreCase) ||
                     name.Contains(c.NameEn, StringComparison.OrdinalIgnoreCase))));
    }

    /// <summary>Prompt-friendly list of category names: «ម្ហូបអាហារ (Food)».</summary>
    public static List<string> ToPromptNames(IEnumerable<Category> categories) =>
        categories
            .Select(c => string.IsNullOrEmpty(c.NameEn) ? c.NameKh : $"{c.NameKh} ({c.NameEn})")
            .Distinct()
            .ToList();
}
