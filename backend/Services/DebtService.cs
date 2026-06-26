using LuyKnhom.Api.Data;
using LuyKnhom.Api.Dtos;
using LuyKnhom.Api.Entities;
using Microsoft.EntityFrameworkCore;

namespace LuyKnhom.Api.Services;

public interface IDebtService
{
    Task<DebtDto> CreateAsync(long userId, CreateDebtDto dto);
    Task<IReadOnlyList<DebtDto>> ListAsync(long userId, DebtDirection? direction, DebtStatus? status);
    Task<DebtDetailDto?> GetAsync(long userId, long id);
    Task<DebtDetailDto?> RecordPaymentAsync(long userId, long debtId, RecordPaymentDto dto);
    Task<DebtDetailDto?> DeletePaymentAsync(long userId, long debtId, long paymentId);
    Task<DebtDetailDto?> UpdateAsync(long userId, long id, UpdateDebtDto dto);
    Task<bool> DeleteAsync(long userId, long id);
}

public class DebtService : IDebtService
{
    private readonly AppDbContext _db;
    public DebtService(AppDbContext db) => _db = db;

    public async Task<DebtDto> CreateAsync(long userId, CreateDebtDto dto)
    {
        var currency = CurrencyRules.Normalize(dto.Currency);
        if (!CurrencyRules.IsSupported(currency))
            throw new ArgumentException($"Unsupported currency '{dto.Currency}'");
        if (dto.PrincipalMinor <= 0)
            throw new ArgumentException("PrincipalMinor must be positive");

        var person = await _db.Persons.FirstOrDefaultAsync(p => p.Id == dto.PersonId && p.UserId == userId);
        if (person is null) throw new ArgumentException("Invalid person");

        var debt = new Debt
        {
            UserId = userId,
            PersonId = dto.PersonId,
            Direction = dto.Direction,
            PrincipalMinor = dto.PrincipalMinor,
            Currency = currency,
            DueDate = dto.DueDate,
            Status = DebtStatus.Pending,
            Note = dto.Note,
            CreatedAt = DateTime.UtcNow
        };
        _db.Debts.Add(debt);
        await _db.SaveChangesAsync();

        return MapDebt(debt, person.Name, 0, person.TelegramUserId != null);
    }

    public async Task<IReadOnlyList<DebtDto>> ListAsync(long userId, DebtDirection? direction, DebtStatus? status)
    {
        var q = _db.Debts.Where(d => d.UserId == userId);
        if (direction is { } dir) q = q.Where(d => d.Direction == dir);
        if (status is { } st) q = q.Where(d => d.Status == st);

        var rows = await q
            .OrderBy(d => d.Status == DebtStatus.Paid) // unpaid first
            .ThenBy(d => d.DueDate ?? DateTime.MaxValue)
            .Select(d => new
            {
                Debt = d,
                PersonName = d.Person.Name,
                PersonLinked = d.Person.TelegramUserId != null,
                Paid = d.Payments.Sum(p => (long?)p.AmountMinor) ?? 0
            })
            .ToListAsync();

        return rows.Select(r => MapDebt(r.Debt, r.PersonName, r.Paid, r.PersonLinked)).ToList();
    }

    public async Task<DebtDetailDto?> GetAsync(long userId, long id)
    {
        var debt = await _db.Debts
            .Include(d => d.Person)
            .Include(d => d.Payments)
            .FirstOrDefaultAsync(d => d.Id == id && d.UserId == userId);
        if (debt is null) return null;

        var paid = debt.Payments.Sum(p => p.AmountMinor);
        var payments = debt.Payments
            .OrderByDescending(p => p.PaidAt).ThenByDescending(p => p.Id)
            .Select(p => new DebtPaymentDto(p.Id, new Money(p.AmountMinor, p.Currency), p.KhqrMd5, p.PaidAt, p.Note))
            .ToList();

        return new DebtDetailDto(MapDebt(debt, debt.Person.Name, paid, debt.Person.TelegramUserId != null), payments);
    }

    public async Task<DebtDetailDto?> RecordPaymentAsync(long userId, long debtId, RecordPaymentDto dto)
    {
        var debt = await _db.Debts
            .Include(d => d.Person)
            .Include(d => d.Payments)
            .FirstOrDefaultAsync(d => d.Id == debtId && d.UserId == userId);
        if (debt is null) return null;

        if (dto.AmountMinor <= 0)
            throw new ArgumentException("AmountMinor must be positive");
        var currency = CurrencyRules.Normalize(dto.Currency);
        if (currency != debt.Currency)
            throw new ArgumentException($"Payment currency must match debt currency ({debt.Currency})");

        // Post a matching income/expense so debts flow into the money totals:
        // a receivable repaid = income; paying off a payable = expense.
        var txnType = debt.Direction == DebtDirection.Receivable ? TransactionType.Income : TransactionType.Expense;
        var txn = new Transaction
        {
            UserId = debt.UserId,
            Type = txnType,
            AmountMinor = dto.AmountMinor,
            Currency = currency,
            RateSnapshot = currency == "USD" ? 4100m : 1m,
            Note = (debt.Direction == DebtDirection.Receivable ? "សងបំណុលពី " : "សងបំណុលឱ្យ ") + debt.Person.Name,
            OccurredAt = DateTime.UtcNow,
            CreatedAt = DateTime.UtcNow
        };
        _db.Transactions.Add(txn);
        await _db.SaveChangesAsync(); // get txn.Id for the payment link

        var payment = new DebtPayment
        {
            DebtId = debt.Id,
            AmountMinor = dto.AmountMinor,
            Currency = currency,
            KhqrMd5 = dto.KhqrMd5,
            Note = dto.Note,
            PaidAt = DateTime.UtcNow,
            TransactionId = txn.Id
        };
        _db.DebtPayments.Add(payment);

        // Recompute status from the new running total.
        var paid = debt.Payments.Sum(p => p.AmountMinor) + payment.AmountMinor;
        debt.Status = paid <= 0
            ? DebtStatus.Pending
            : paid >= debt.PrincipalMinor ? DebtStatus.Paid : DebtStatus.Partial;

        await _db.SaveChangesAsync();
        return await GetAsync(userId, debtId);
    }

    public async Task<DebtDetailDto?> DeletePaymentAsync(long userId, long debtId, long paymentId)
    {
        var debt = await _db.Debts
            .Include(d => d.Person)
            .Include(d => d.Payments)
            .FirstOrDefaultAsync(d => d.Id == debtId && d.UserId == userId);
        if (debt is null) return null;

        var payment = debt.Payments.FirstOrDefault(p => p.Id == paymentId);
        if (payment is null) return null;

        if (!string.IsNullOrEmpty(payment.KhqrMd5))
            throw new InvalidOperationException("Cannot delete auto-confirmed KHQR payments");

        // Reverse the linked income/expense transaction this payment posted.
        if (payment.TransactionId is { } txnId)
        {
            var txn = await _db.Transactions.FirstOrDefaultAsync(t => t.Id == txnId && t.UserId == userId);
            if (txn is not null) _db.Transactions.Remove(txn);
        }

        _db.DebtPayments.Remove(payment);

        // Recompute status from the remaining payments.
        var paid = debt.Payments.Where(p => p.Id != paymentId).Sum(p => p.AmountMinor);
        debt.Status = paid <= 0
            ? DebtStatus.Pending
            : paid >= debt.PrincipalMinor ? DebtStatus.Paid : DebtStatus.Partial;

        await _db.SaveChangesAsync();
        return await GetAsync(userId, debtId);
    }

    public async Task<DebtDetailDto?> UpdateAsync(long userId, long id, UpdateDebtDto dto)
    {
        var debt = await _db.Debts
            .Include(d => d.Payments)
            .FirstOrDefaultAsync(d => d.Id == id && d.UserId == userId);
        if (debt is null) return null;

        if (dto.PrincipalMinor <= 0)
            throw new ArgumentException("PrincipalMinor must be positive");

        debt.Direction = dto.Direction;
        debt.PrincipalMinor = dto.PrincipalMinor;
        debt.DueDate = dto.DueDate;
        debt.Note = dto.Note;

        // Principal may now be ≤ what's already paid — recompute status accordingly.
        var paid = debt.Payments.Sum(p => p.AmountMinor);
        debt.Status = paid <= 0
            ? DebtStatus.Pending
            : paid >= debt.PrincipalMinor ? DebtStatus.Paid : DebtStatus.Partial;

        await _db.SaveChangesAsync();
        return await GetAsync(userId, id);
    }

    public async Task<bool> DeleteAsync(long userId, long id)
    {
        var debt = await _db.Debts
            .Include(d => d.Payments)
            .FirstOrDefaultAsync(d => d.Id == id && d.UserId == userId);
        if (debt is null) return false;

        var invoices = await _db.KhqrInvoices.Where(x => x.DebtId == id).ToListAsync();
        _db.KhqrInvoices.RemoveRange(invoices);

        _db.DebtPayments.RemoveRange(debt.Payments);
        _db.Debts.Remove(debt);
        await _db.SaveChangesAsync();
        return true;
    }

    private static DebtDto MapDebt(Debt d, string personName, long paid, bool debtorLinked)
    {
        var remaining = Math.Max(0, d.PrincipalMinor - paid);
        return new DebtDto(
            d.Id, d.PersonId, personName, d.Direction,
            new Money(d.PrincipalMinor, d.Currency),
            new Money(paid, d.Currency),
            new Money(remaining, d.Currency),
            d.DueDate, d.Status, d.Note, d.CreatedAt, d.LastRemindedAt,
            debtorLinked);
    }
}
