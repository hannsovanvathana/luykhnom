namespace LuyKnhom.Api.Services;

/// <summary>Exact minor-unit conversions used by financial summaries.</summary>
public static class MoneyMath
{
    public const decimal DefaultUsdToKhrRate = 4100m;

    public static decimal NormalizeUsdToKhrRate(decimal? rate) =>
        rate is > 0m ? rate.Value : DefaultUsdToKhrRate;

    public static long UsdCentsToKhr(long usdCents, decimal usdToKhrRate)
    {
        if (usdToKhrRate <= 0m)
            throw new ArgumentOutOfRangeException(nameof(usdToKhrRate), "Exchange rate must be positive");

        return checked((long)decimal.Round(
            usdCents * usdToKhrRate / 100m,
            0,
            MidpointRounding.AwayFromZero));
    }

    public static long ConvertToKhr(long amountMinor, string currency, decimal usdToKhrRate) =>
        string.Equals(currency, "USD", StringComparison.OrdinalIgnoreCase)
            ? UsdCentsToKhr(amountMinor, usdToKhrRate)
            : amountMinor;
}
