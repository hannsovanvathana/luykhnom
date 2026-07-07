using System.Globalization;
using LuyKnhom.Api.Data;
using LuyKnhom.Api.Dtos;
using LuyKnhom.Api.Entities;
using LuyKnhom.Api.Services.Bot;
using Microsoft.EntityFrameworkCore;

namespace LuyKnhom.Api.Services;

/// <summary>
/// Checks KHQR invoices against Bakong and settles paid ones: records the debt
/// payment (idempotent on md5), flips the invoice to Paid, and DMs the owner.
/// Used both on-demand (the QR-status endpoint) and by the polling job.
/// </summary>
public interface IKhqrSettlementService
{
    /// <summary>Check one invoice (owner-scoped when userId given). Returns its status, or null if not found.</summary>
    Task<KhqrStatus?> CheckAndSettleAsync(long invoiceId, long? userId, CancellationToken ct = default);

    /// <summary>
    /// Owner manually marks a pending invoice as paid (records the debt payment + flips
    /// to Paid). The fallback when Bakong auto-confirm isn't available (non-KH hosting).
    /// Idempotent on the invoice md5. Returns the resulting status, or null if not found.
    /// </summary>
    Task<KhqrStatus?> ConfirmManuallyAsync(long invoiceId, long userId, CancellationToken ct = default);

    /// <summary>Poll every open invoice (used by the Hangfire job).</summary>
    Task PollAllOpenAsync(CancellationToken ct = default);
}

public class KhqrSettlementService : IKhqrSettlementService
{
    private readonly AppDbContext _db;
    private readonly IBakongPaymentService _bakong;
    private readonly IDebtService _debts;
    private readonly ITransactionService _transactions;
    private readonly ITelegramSender _sender;
    private readonly BakongOptions _opts;
    private readonly ILogger<KhqrSettlementService> _log;

    public KhqrSettlementService(
        AppDbContext db, IBakongPaymentService bakong, IDebtService debts,
        ITransactionService transactions,
        ITelegramSender sender, Microsoft.Extensions.Options.IOptions<BakongOptions> opts,
        ILogger<KhqrSettlementService> log)
    {
        _db = db; _bakong = bakong; _debts = debts; _transactions = transactions;
        _sender = sender; _opts = opts.Value; _log = log;
    }

    public async Task<KhqrStatus?> CheckAndSettleAsync(long invoiceId, long? userId, CancellationToken ct = default)
    {
        var q = _db.KhqrInvoices.Where(i => i.Id == invoiceId);
        if (userId is { } uid) q = q.Where(i => i.UserId == uid);
        var inv = await q.FirstOrDefaultAsync(ct);
        if (inv is null) return null;

        await TrySettleAsync(inv, ct);
        await _db.SaveChangesAsync(ct);
        return inv.Status;
    }

    public async Task<KhqrStatus?> ConfirmManuallyAsync(long invoiceId, long userId, CancellationToken ct = default)
    {
        var inv = await _db.KhqrInvoices
            .FirstOrDefaultAsync(i => i.Id == invoiceId && i.UserId == userId, ct);
        if (inv is null) return null;
        if (inv.Status != KhqrStatus.Pending) return inv.Status;   // already Paid/Expired — no-op

        if (inv.DebtId is { } debtId)
        {
            // Same idempotency guard as auto-confirm: never double-record the same QR.
            var already = await _db.DebtPayments.AnyAsync(p => p.KhqrMd5 == inv.Md5, ct);
            DebtDetailDto? detail = null;
            if (!already)
                detail = await _debts.RecordPaymentAsync(inv.UserId, debtId,
                    new RecordPaymentDto(inv.AmountMinor, inv.Currency, " បញ្ជាក់ដោយដៃ (manual confirm)", inv.Md5));

            inv.Status = KhqrStatus.Paid;
            await _db.SaveChangesAsync(ct);
            await NotifyOwnerAsync(inv, detail, ct);
        }
        else
        {
            // Standalone collect-money QR confirmed by hand. A fixed-amount invoice
            // records that amount as income; an open-amount one has no known amount
            // (manual confirm exists precisely because Bakong isn't reachable), so it
            // just flips Paid and the owner logs the income normally.
            await RecordStandaloneIncomeAsync(inv, inv.AmountMinor, inv.Currency, "manual confirm", ct);
            inv.Status = KhqrStatus.Paid;
            await _db.SaveChangesAsync(ct);
        }

        _log.LogInformation("KHQR invoice {Id} manually confirmed by owner {UserId} ({Amount} {Cur}).",
            inv.Id, userId, inv.AmountMinor, inv.Currency);
        return inv.Status;
    }

    public async Task PollAllOpenAsync(CancellationToken ct = default)
    {
        if (!_bakong.IsEnabled) return;

        var minCreated = DateTime.UtcNow.AddHours(-_opts.InvoiceMaxAgeHours);
        var open = await _db.KhqrInvoices
            .Where(i => i.Status == KhqrStatus.Pending && i.CreatedAt > minCreated)
            .ToListAsync(ct);

        foreach (var inv in open)
            await TrySettleAsync(inv, ct);

        await _db.SaveChangesAsync(ct);
    }

    private async Task TrySettleAsync(KhqrInvoice inv, CancellationToken ct)
    {
        if (inv.Status != KhqrStatus.Pending) return;
        if (inv.ExpiresAt < DateTime.UtcNow) { inv.Status = KhqrStatus.Expired; return; }
        if (!_bakong.IsEnabled) return;

        if (inv.DebtId is { } debtId)
        {
            if (!await _bakong.IsPaidAsync(inv.Md5, ct)) return;

            // Idempotency guard (also enforced by a unique index on DebtPayment.KhqrMd5).
            var already = await _db.DebtPayments.AnyAsync(p => p.KhqrMd5 == inv.Md5, ct);
            DebtDetailDto? detail = null;
            if (!already)
                detail = await _debts.RecordPaymentAsync(inv.UserId, debtId,
                    new RecordPaymentDto(inv.AmountMinor, inv.Currency, "Bakong auto-confirm", inv.Md5));

            inv.Status = KhqrStatus.Paid;
            await NotifyOwnerAsync(inv, detail, ct);
        }
        else
        {
            // Standalone "collect money" QR. For open-amount QRs the invoice carries 0 —
            // the real amount comes from Bakong's settled transaction.
            var payment = await _bakong.GetPaymentAsync(inv.Md5, ct);
            if (payment is null) return;

            var amountMinor = inv.AmountMinor > 0 ? inv.AmountMinor : payment.AmountMinor ?? 0;
            var currency = inv.AmountMinor > 0 ? inv.Currency
                : CurrencyRules.IsSupported(payment.Currency ?? "") ? payment.Currency! : inv.Currency;
            await RecordStandaloneIncomeAsync(inv, amountMinor, currency, "Bakong auto-confirm", ct);

            inv.Status = KhqrStatus.Paid;
            await NotifyOwnerAsync(inv, null, ct);
        }

        _log.LogInformation("KHQR invoice {Id} auto-confirmed ({Amount} {Cur}).",
            inv.Id, inv.AmountMinor, inv.Currency);
    }

    /// <summary>
    /// Records the received money of a standalone (non-debt) invoice as an Income
    /// transaction. Statuses are checked before callers reach here, so the only
    /// duplication risk is a sub-second race between the poll job and the on-demand
    /// status check — accepted (same class of race as manual confirm).
    /// </summary>
    private async Task RecordStandaloneIncomeAsync(
        KhqrInvoice inv, long amountMinor, string currency, string noteSuffix, CancellationToken ct)
    {
        if (amountMinor <= 0) return;
        decimal? rate = null;
        if (currency == "USD")
            rate = await _db.Users.Where(u => u.Id == inv.UserId).Select(u => u.UsdToKhrRate).FirstAsync(ct);
        await _transactions.CreateAsync(inv.UserId, new CreateTransactionDto(
            TransactionType.Income, amountMinor, currency,
            null, $"ទទួលប្រាក់តាម KHQR ({noteSuffix})", DateTime.UtcNow, rate));
    }

    private async Task NotifyOwnerAsync(KhqrInvoice inv, DebtDetailDto? detail, CancellationToken ct)
    {
        if (!_sender.IsEnabled) return;
        var owner = await _db.Users.FindAsync(new object?[] { inv.UserId }, ct);
        if (owner?.TelegramUserId is not { } chatId) return;

        var amt = FormatMinor(inv.AmountMinor, inv.Currency);
        if (inv.DebtId is null)
        {
            // Standalone collect-money QR — there is no debtor to name.
            var amtText = inv.AmountMinor > 0 ? $" {amt}" : "";
            await _sender.SendTextAsync(chatId, $"បានទទួលប្រាក់{amtText} តាម KHQR។", ct);
            return;
        }

        var who = detail?.Debt.PersonName ?? "អ្នកជំពាក់";
        var tail = detail is null ? ""
            : detail.Debt.Status == DebtStatus.Paid
                ? " បំណុលសងរួចរាល់"
                : $" នៅសល់ {FormatMinor(detail.Debt.Remaining.AmountMinor, detail.Debt.Remaining.Currency)}";
        await _sender.SendTextAsync(chatId, $"បានទទួលប្រាក់ {amt} ពី {who}។{tail}", ct);
    }

    private static string FormatMinor(long minor, string currency) =>
        string.Equals(currency, "USD", StringComparison.OrdinalIgnoreCase)
            ? "$" + (minor / 100m).ToString("N2", CultureInfo.InvariantCulture)
            : minor.ToString("N0", CultureInfo.InvariantCulture) + "៛";
}
