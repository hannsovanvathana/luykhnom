namespace LuyKnhom.Api.Services.Bot;

/// <summary>
/// Hangfire recurring job: poll open KHQR invoices against Bakong and settle paid
/// ones. No-op when the Bakong token is unset. Thin wrapper over the settlement service.
/// </summary>
public class KhqrPollingJob
{
    private readonly IKhqrSettlementService _settlement;
    private readonly ILogger<KhqrPollingJob> _log;

    public KhqrPollingJob(IKhqrSettlementService settlement, ILogger<KhqrPollingJob> log)
    {
        _settlement = settlement;
        _log = log;
    }

    public async Task RunAsync()
    {
        try { await _settlement.PollAllOpenAsync(); }
        catch (Exception ex) { _log.LogWarning(ex, "KHQR polling job failed."); }
    }
}
