using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using Microsoft.Extensions.Options;

namespace LuyKnhom.Api.Services;

/// <summary>Checks whether a KHQR (by md5) has been paid, via the Bakong Open API.</summary>
public interface IBakongPaymentService
{
    bool IsEnabled { get; }
    Task<bool> IsPaidAsync(string md5, CancellationToken ct = default);
    /// <summary>Paid-payment details (amount/currency), or null when not (yet) paid.
    /// Needed for open-amount QRs where the payer typed the amount.</summary>
    Task<BakongPaymentInfo?> GetPaymentAsync(string md5, CancellationToken ct = default);
}

public class BakongPaymentService : IBakongPaymentService
{
    private readonly HttpClient _http;
    private readonly BakongOptions _opts;
    private readonly ILogger<BakongPaymentService> _log;

    public BakongPaymentService(HttpClient http, IOptions<BakongOptions> opts, ILogger<BakongPaymentService> log)
    {
        _opts = opts.Value;
        _log = log;
        _http = http;
        _http.BaseAddress = new Uri(_opts.ApiBaseUrl.TrimEnd('/') + "/");
        _http.Timeout = TimeSpan.FromSeconds(15);
        if (IsEnabled)
            _http.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", _opts.ApiToken);
    }

    public bool IsEnabled => !string.IsNullOrWhiteSpace(_opts.ApiToken);

    public async Task<bool> IsPaidAsync(string md5, CancellationToken ct = default)
        => await GetPaymentAsync(md5, ct) is not null;

    public async Task<BakongPaymentInfo?> GetPaymentAsync(string md5, CancellationToken ct = default)
    {
        if (!IsEnabled || string.IsNullOrWhiteSpace(md5)) return null;
        try
        {
            using var resp = await _http.PostAsJsonAsync("v1/check_transaction_by_md5", new { md5 }, ct);
            if (resp.StatusCode == HttpStatusCode.Unauthorized)
            {
                _log.LogWarning("Bakong API 401 — token invalid/expired. Renew Bakong:ApiToken.");
                return null;
            }
            var json = await resp.Content.ReadAsStringAsync(ct);
            return BakongResponseParser.TryGetPayment(json);
        }
        catch (Exception ex)
        {
            // Transient (timeout / network / non-Cambodia IP) — treat as not-yet-paid.
            _log.LogDebug(ex, "Bakong check failed for md5 (transient).");
            return null;
        }
    }
}
