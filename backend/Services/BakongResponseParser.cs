using System.Text.Json;

namespace LuyKnhom.Api.Services;

/// <summary>
/// Pure parser for Bakong Open API responses (kept separate so it's unit-testable
/// without HTTP). A transaction is considered PAID when the envelope reports
/// responseCode == 0 AND carries a non-null transaction `data` object.
/// </summary>
public static class BakongResponseParser
{
    public static bool IsPaid(string? json)
    {
        if (string.IsNullOrWhiteSpace(json)) return false;
        try
        {
            using var doc = JsonDocument.Parse(json);
            var root = doc.RootElement;
            if (root.ValueKind != JsonValueKind.Object) return false;

            var code = root.TryGetProperty("responseCode", out var rc) && rc.ValueKind == JsonValueKind.Number
                ? rc.GetInt32()
                : -1;
            var hasData = root.TryGetProperty("data", out var data) && data.ValueKind == JsonValueKind.Object;
            return code == 0 && hasData;
        }
        catch (JsonException)
        {
            return false;
        }
    }
}
