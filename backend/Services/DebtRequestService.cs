using LuyKnhom.Api.Data;
using LuyKnhom.Api.Dtos;
using LuyKnhom.Api.Entities;
using Microsoft.EntityFrameworkCore;

namespace LuyKnhom.Api.Services;

/// <summary>
/// High-level service for one-tap debt payment requests.
/// Reuses KhqrService to generate a payment QR for a specific debt.
/// </summary>
public interface IDebtRequestService
{
    /// <summary>
    /// Generate a payment request (KHQR) for a debt.
    /// Returns the existing KhqrResultDto from KhqrService.
    /// </summary>
    Task<KhqrResultDto?> GeneratePaymentRequestAsync(long userId, long debtId, CancellationToken ct);
}

public class DebtRequestService : IDebtRequestService
{
    private readonly AppDbContext _db;
    private readonly IKhqrService _khqr;

    public DebtRequestService(AppDbContext db, IKhqrService khqr)
    {
        _db = db;
        _khqr = khqr;
    }

    public async Task<KhqrResultDto?> GeneratePaymentRequestAsync(long userId, long debtId, CancellationToken ct)
    {
        // Verify the debt belongs to this user and is still pending
        var debt = await _db.Debts
            .AsNoTracking()
            .FirstOrDefaultAsync(d => d.Id == debtId && d.UserId == userId && d.Status == DebtStatus.Pending, ct);

        if (debt is null) return null;

        try
        {
            return await _khqr.GenerateForDebtAsync(userId, debtId);
        }
        catch (Exception)
        {
            // KhqrService throws on invalid state (already paid, no Bakong id, etc.)
            return null;
        }
    }
}