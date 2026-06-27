namespace LuyKnhom.Api.Services;

/// <summary>
/// Bakong Open API settings. When <see cref="ApiToken"/> is empty the whole
/// auto-confirm feature is disabled (no polling, no live checks) — exactly like
/// the bot token gate. Requires a Cambodia-hosted server (Bakong is geo-restricted).
/// </summary>
public class BakongOptions
{
    public const string SectionName = "Bakong";

    public string ApiBaseUrl { get; set; } = "https://api-bakong.nbc.gov.kh";

    /// <summary>Bearer token from the Bakong Developer portal. Empty => feature off.</summary>
    public string ApiToken { get; set; } = string.Empty;

    /// <summary>Stop polling an invoice after this many hours (it also has its own expiry).</summary>
    public int InvoiceMaxAgeHours { get; set; } = 24;
}
