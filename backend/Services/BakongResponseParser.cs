using System.Text.Json;

namespace LuyKnhom.Api.Services;

/// <summary>
/// Pure parser for Bakong Open API responses (kept separate so it's unit-testable
/// without HTTP). A transaction is considered PAID when the envelope reports
/// responseCode == 0 AND carries a non-null transaction `data` object.
/// </summary>
public static class BakongResponseParser
{
    public static bool IsPaid(string? json) => TryGetPayment(json) is not null;

    /// <summary>
    /// The settled payment's amount/currency from Bakong's `data` object, or null when
    /// not paid. Needed for open-amount QRs, where the payer typed the amount and the
    /// invoice itself carries 0. AmountMinor follows the app's integer-money rule
    /// (KHR = whole riel, USD = cents).
    /// </summary>
    public static BakongPaymentInfo? TryGetPayment(string? json)
    {
        if (string.IsNullOrWhiteSpace(json)) return null;
        try
        {
            using var doc = JsonDocument.Parse(json);
            var root = doc.RootElement;
            if (root.ValueKind != JsonValueKind.Object) return null;

            var code = root.TryGetProperty("responseCode", out var rc) && rc.ValueKind == JsonValueKind.Number
                ? rc.GetInt32()
                : -1;
            if (code != 0 || !root.TryGetProperty("data", out var data) || data.ValueKind != JsonValueKind.Object)
                return null;

            string? currency = null;
            if (data.TryGetProperty("currency", out var cur) && cur.ValueKind == JsonValueKind.String)
                currency = cur.GetString()?.Trim().ToUpperInvariant();

            long? amountMinor = null;
            if (data.TryGetProperty("amount", out var amt) && amt.ValueKind == JsonValueKind.Number)
            {
                var value = amt.GetDecimal();
                amountMinor = currency == "USD"
                    ? (long)Math.Round(value * 100m)
                    : (long)Math.Round(value);
            }

            return new BakongPaymentInfo(amountMinor, currency);
        }
        catch (JsonException)
        {
            return null;
        }
    }
}

/// <summary>Settled-payment details parsed from a Bakong check response.</summary>
public record BakongPaymentInfo(long? AmountMinor, string? Currency);
