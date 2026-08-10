namespace LuyKnhom.Api.Services;

/// <summary>Validation shared by every API surface that stores a Bakong account id.</summary>
public static class BakongAccountRules
{
    public const int MaxLength = 100;

    public static bool TryNormalize(string? raw, out string normalized, out string error)
    {
        normalized = raw?.Trim() ?? string.Empty;
        error = string.Empty;

        if (normalized.Length == 0)
        {
            error = "សូមបញ្ចូលគណនី Bakong។";
            return false;
        }

        if (normalized.Length > MaxLength)
        {
            error = $"គណនី Bakong មិនអាចលើស {MaxLength} តួអក្សរបានទេ។";
            return false;
        }

        var separator = normalized.IndexOf('@');
        if (separator <= 0 || separator != normalized.LastIndexOf('@') || separator == normalized.Length - 1
            || normalized.Any(char.IsWhiteSpace))
        {
            error = "គណនី Bakong ត្រូវមានទម្រង់ name@bank។";
            return false;
        }

        return true;
    }

    public static string? NormalizeOptional(string? raw)
    {
        if (string.IsNullOrWhiteSpace(raw)) return null;
        if (!TryNormalize(raw, out var normalized, out var error))
            throw new ArgumentException(error, nameof(raw));
        return normalized;
    }
}
