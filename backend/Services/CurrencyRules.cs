namespace LuyKnhom.Api.Services;

/// <summary>Shared rules for the two supported currencies.</summary>
public static class CurrencyRules
{
    public const string Base = "KHR";
    public static readonly string[] Supported = { "KHR", "USD" };

    public static string Normalize(string? currency)
    {
        var c = (currency ?? "").Trim().ToUpperInvariant();
        return c;
    }

    public static bool IsSupported(string? currency) =>
        Supported.Contains(Normalize(currency));
}
