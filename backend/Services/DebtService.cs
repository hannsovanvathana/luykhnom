using LuyKnhom.Api.Data;
using LuyKnhom.Api.Dtos;
using LuyKnhom.Api.Entities;
using LuyKnhom.Api.Services.Bot;
using Microsoft.EntityFrameworkCore;
using System.Data;

namespace LuyKnhom.Api.Services;

public interface IDebtService
{
    Task<DebtDto> CreateAsync(long userId, CreateDebtDto dto);
    Task<IReadOnlyList<DebtDto>> ListAsync(long userId, DebtDirection? direction, DebtStatus? status);
    Task<DebtDetailDto?> GetAsync(long userId, long id);
    Task<DebtDashboardDto> GetDashboardAsync(long userId, string currency);
    Task<DebtDetailDto?> RecordPaymentAsync(long userId, long debtId, RecordPaymentDto dto);
    Task<DebtDetailDto?> SubmitProofAsync(long userId, long debtId, SubmitProofDto dto);
    Task<DebtDetailDto?> VerifyPaymentAsync(long userId, long debtId, long paymentId, VerifyPaymentDto dto);
    Task<DebtDetailDto?> DeletePaymentAsync(long userId, long debtId, long paymentId);
    Task<DebtDetailDto?> UpdateAsync(long userId, long id, UpdateDebtDto dto);
    Task<IReadOnlyList<DebtDto>?> CreateInstallmentsAsync(long userId, long debtId, CreateInstallmentDto dto);
    Task<DebtDetailDto?> WriteOffAsync(long userId, long debtId);
    Task<bool> DeleteAsync(long userId, long id);
}

public class DebtService : IDebtService
{
    private readonly AppDbContext _db;
    private readonly IKhqrService _khqr;
    private readonly ITelegramSender _sender;

    public DebtService(AppDbContext db, IKhqrService khqr, ITelegramSender sender)
    {
        _db = db;
        _khqr = khqr;
        _sender = sender;
    }

    /// <summary>The user's configured USD→KHR rate, used as the snapshot for USD
    /// transfer transactions. Falls back to 4100 if unset.</summary>
    private async Task<decimal> GetUserUsdRateAsync(long userId)
    {
        var rate = await _db.Users.Where(u => u.Id == userId)
            .Select(u => (decimal?)u.UsdToKhrRate).FirstOrDefaultAsync();
        return rate is > 0 ? rate.Value : 4100m;
    }

    public async Task<DebtDto> CreateAsync(long userId, CreateDebtDto dto)
    {
        await using var dbTransaction = await _db.Database.BeginTransactionAsync(IsolationLevel.Serializable);
        var currency = CurrencyRules.Normalize(dto.Currency);
        if (!CurrencyRules.IsSupported(currency))
            throw new ArgumentException($"Unsupported currency '{dto.Currency}'");
        if (dto.PrincipalMinor <= 0)
            throw new ArgumentException("PrincipalMinor must be positive");

        var person = await _db.Persons.FirstOrDefaultAsync(p => p.Id == dto.PersonId && p.UserId == userId);
        if (person is null) throw new ArgumentException("Invalid person");

        var usdRate = await GetUserUsdRateAsync(userId);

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

        // Record the cash hand-over as a TRANSFER (counts toward the cash balance / net
        // worth, but excluded from the P&L and monthly income/expense totals): lending money
        // is cash OUT, taking on a payable is cash IN. This keeps net worth correct — lending
        // 100 is cash −100 + receivable +100 = no change.
        var principalTxn = new Transaction
        {
            UserId = userId,
            Type = debt.Direction == DebtDirection.Receivable ? TransactionType.Expense : TransactionType.Income,
            AmountMinor = debt.PrincipalMinor,
            Currency = currency,
            RateSnapshot = currency == "USD" ? usdRate : 1m,
            IsTransfer = true,
            Note = (debt.Direction == DebtDirection.Receivable ? "ឱ្យខ្ចី · " : "ខ្ចីពី · ") + person.Name,
            OccurredAt = DateTime.UtcNow,
            CreatedAt = DateTime.UtcNow,
        };
        _db.Transactions.Add(principalTxn);
        await _db.SaveChangesAsync();
        debt.PrincipalTransactionId = principalTxn.Id;
        await _db.SaveChangesAsync();
        await dbTransaction.CommitAsync();

        if (debt.Direction == DebtDirection.Receivable)
        {
            try
            {
                // Auto-generate KHQR upon creation as requested
                await _khqr.GenerateForDebtAsync(userId, debt.Id);
            }
            catch (Exception)
            {
                // Ignore if user has no Bakong account configured
            }
        }

        return MapDebt(debt, person.Name, 0, person.TelegramUserId != null, person.TrustScore, person.Phone, person.TelegramUsername);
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
                PersonPhone = d.Person.Phone,
                PersonUsername = d.Person.TelegramUsername,
                TrustScore = d.Person.TrustScore,
                Paid = d.Payments.Where(p => p.VerificationStatus == PaymentVerificationStatus.Approved).Sum(p => (long?)p.AmountMinor) ?? 0
            })
            .ToListAsync();

        return rows.Select(r => MapDebt(r.Debt, r.PersonName, r.Paid, r.PersonLinked, r.TrustScore, r.PersonPhone, r.PersonUsername)).ToList();
    }

    public async Task<DebtDetailDto?> GetAsync(long userId, long id)
    {
        var debt = await _db.Debts
            .Include(d => d.Person)
            .Include(d => d.Payments)
            .FirstOrDefaultAsync(d => d.Id == id && d.UserId == userId);
        if (debt is null) return null;

        var paid = debt.Payments.Where(p => p.VerificationStatus == PaymentVerificationStatus.Approved).Sum(p => p.AmountMinor);
        var payments = debt.Payments
            .OrderByDescending(p => p.PaidAt).ThenByDescending(p => p.Id)
            .Select(p => new DebtPaymentDto(p.Id, new Money(p.AmountMinor, p.Currency), p.KhqrMd5, p.PaidAt, p.Note, p.VerificationStatus, p.ReceiptImage))
            .ToList();

        return new DebtDetailDto(MapDebt(debt, debt.Person.Name, paid, debt.Person.TelegramUserId != null, debt.Person.TrustScore, debt.Person.Phone, debt.Person.TelegramUsername), payments);
    }

    public async Task<DebtDashboardDto> GetDashboardAsync(long userId, string currency)
    {
        var normCurrency = CurrencyRules.Normalize(currency);
        var allDebts = await _db.Debts
            .Include(d => d.Payments)
            .Where(d => d.UserId == userId && d.Currency == normCurrency)
            .ToListAsync();

        long receivableRemaining = 0;
        long payableRemaining = 0;
        long collectedThisMonth = 0;
        long outstandingTotal = 0;
        long overdueTotal = 0;
        long incomeFromCollection = 0;
        long expenseFromRepayment = 0;

        var now = FinanceCalendar.ToLocal(DateTime.UtcNow);
        var (startOfMonth, _) = FinanceCalendar.MonthRangeUtc(now.Year, now.Month);

        foreach (var d in allDebts)
        {
            var approvedPaid = d.Payments.Where(p => p.VerificationStatus == PaymentVerificationStatus.Approved).Sum(p => p.AmountMinor);
            var remaining = Math.Max(0, d.PrincipalMinor - approvedPaid);

            if (d.Direction == DebtDirection.Receivable)
            {
                if (d.Status != DebtStatus.Paid && d.Status != DebtStatus.Cancelled)
                {
                    receivableRemaining += remaining;
                    outstandingTotal += remaining;
                    if (d.DueDate.HasValue && d.DueDate.Value.Date < now.Date)
                        overdueTotal += remaining;
                }
                
                var collectedThisMonthMinor = d.Payments
                    .Where(p => p.VerificationStatus == PaymentVerificationStatus.Approved && p.PaidAt >= startOfMonth)
                    .Sum(p => p.AmountMinor);
                collectedThisMonth += collectedThisMonthMinor;
                incomeFromCollection += approvedPaid;
            }
            else
            {
                if (d.Status != DebtStatus.Paid && d.Status != DebtStatus.Cancelled)
                {
                    payableRemaining += remaining;
                }
                expenseFromRepayment += approvedPaid;
            }
        }

        return new DebtDashboardDto(
            new Money(receivableRemaining, normCurrency),
            new Money(payableRemaining, normCurrency),
            new Money(collectedThisMonth, normCurrency),
            new Money(outstandingTotal, normCurrency),
            new Money(overdueTotal, normCurrency),
            new Money(incomeFromCollection, normCurrency),
            new Money(expenseFromRepayment, normCurrency)
        );
    }

    public async Task<DebtDetailDto?> RecordPaymentAsync(long userId, long debtId, RecordPaymentDto dto)
    {
        await using var dbTransaction = await _db.Database.BeginTransactionAsync(IsolationLevel.Serializable);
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
        EnsurePayableAmount(debt, dto.AmountMinor);

        // Post the cash movement as a TRANSFER (cash in/out, but NOT P&L income/expense):
        // a receivable repaid = cash in; paying off a payable = cash out.
        var txnType = debt.Direction == DebtDirection.Receivable ? TransactionType.Income : TransactionType.Expense;
        var txn = new Transaction
        {
            UserId = debt.UserId,
            Type = txnType,
            AmountMinor = dto.AmountMinor,
            Currency = currency,
            RateSnapshot = currency == "USD" ? await GetUserUsdRateAsync(userId) : 1m,
            IsTransfer = true,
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
            TransactionId = txn.Id,
            VerificationStatus = PaymentVerificationStatus.Approved,
            VerifiedAt = DateTime.UtcNow
        };
        _db.DebtPayments.Add(payment);

        if (debt.DueDate.HasValue && debt.DueDate.Value.Date < FinanceCalendar.ToLocal(DateTime.UtcNow).Date)
            debt.Person.TrustScore = Math.Max(0, debt.Person.TrustScore - 10);
        else
            debt.Person.TrustScore = Math.Min(1000, debt.Person.TrustScore + 15);

        // Recompute status from the new running total.
        var paid = debt.Payments.Where(p => p.VerificationStatus == PaymentVerificationStatus.Approved).Sum(p => p.AmountMinor) + payment.AmountMinor;
        debt.Status = paid <= 0
            ? DebtStatus.Pending
            : paid >= debt.PrincipalMinor ? DebtStatus.Paid : DebtStatus.Partial;

        await _db.SaveChangesAsync();
        await dbTransaction.CommitAsync();
        return await GetAsync(userId, debtId);
    }

    public async Task<DebtDetailDto?> SubmitProofAsync(long userId, long debtId, SubmitProofDto dto)
    {
        await using var dbTransaction = await _db.Database.BeginTransactionAsync(IsolationLevel.Serializable);
        var debt = await _db.Debts.FirstOrDefaultAsync(d => d.Id == debtId && d.UserId == userId);
        if (debt is null) return null;

        var currency = CurrencyRules.Normalize(dto.Currency);
        if (currency != debt.Currency)
            throw new ArgumentException($"Payment currency must match debt currency ({debt.Currency})");
        if (dto.AmountMinor <= 0)
            throw new ArgumentException("AmountMinor must be positive");
        if (string.IsNullOrWhiteSpace(dto.ReceiptImageBase64))
            throw new ArgumentException("Receipt image is required");
        if (dto.ReceiptImageBase64.Length > 8_000_000)
            throw new ArgumentException("Receipt image is too large");
        EnsurePayableAmount(debt, dto.AmountMinor);

        var payment = new DebtPayment
        {
            DebtId = debt.Id,
            AmountMinor = dto.AmountMinor,
            Currency = currency,
            ReceiptImage = dto.ReceiptImageBase64, // Assume base64 string or URL
            Note = dto.Note,
            PaidAt = DateTime.UtcNow,
            VerificationStatus = PaymentVerificationStatus.Pending
        };
        _db.DebtPayments.Add(payment);
        await _db.SaveChangesAsync();
        await dbTransaction.CommitAsync();
        return await GetAsync(userId, debtId);
    }

    public async Task<DebtDetailDto?> VerifyPaymentAsync(long userId, long debtId, long paymentId, VerifyPaymentDto dto)
    {
        await using var dbTransaction = await _db.Database.BeginTransactionAsync(IsolationLevel.Serializable);
        var debt = await _db.Debts
            .Include(d => d.Person)
            .Include(d => d.Payments)
            .FirstOrDefaultAsync(d => d.Id == debtId && d.UserId == userId);
        if (debt is null) return null;

        var payment = debt.Payments.FirstOrDefault(p => p.Id == paymentId);
        if (payment is null) return null;

        if (payment.VerificationStatus != PaymentVerificationStatus.Pending)
            throw new InvalidOperationException("Payment is already verified");
        if (dto.Status == PaymentVerificationStatus.Pending)
            throw new InvalidOperationException("Verification status must be Approved or Rejected");

        if (dto.Status == PaymentVerificationStatus.Approved)
        {
            var alreadyApproved = debt.Payments
                .Where(p => p.Id != payment.Id && p.VerificationStatus == PaymentVerificationStatus.Approved)
                .Sum(p => p.AmountMinor);
            if (payment.AmountMinor > debt.PrincipalMinor - alreadyApproved)
                throw new InvalidOperationException("Payment exceeds the debt's remaining balance");
        }

        payment.VerificationStatus = dto.Status;
        payment.VerifiedAt = DateTime.UtcNow;

        if (dto.Status == PaymentVerificationStatus.Approved)
        {
            var txnType = debt.Direction == DebtDirection.Receivable ? TransactionType.Income : TransactionType.Expense;
            var txn = new Transaction
            {
                UserId = debt.UserId,
                Type = txnType,
                AmountMinor = payment.AmountMinor,
                Currency = payment.Currency,
                RateSnapshot = payment.Currency == "USD" ? await GetUserUsdRateAsync(userId) : 1m,
                IsTransfer = true,
                Note = (debt.Direction == DebtDirection.Receivable ? "សងបំណុលពី " : "សងបំណុលឱ្យ ") + debt.Person.Name,
                OccurredAt = DateTime.UtcNow,
                CreatedAt = DateTime.UtcNow
            };
            _db.Transactions.Add(txn);
            await _db.SaveChangesAsync();
            payment.TransactionId = txn.Id;
            
            if (debt.DueDate.HasValue && debt.DueDate.Value.Date < FinanceCalendar.ToLocal(DateTime.UtcNow).Date)
                debt.Person.TrustScore = Math.Max(0, debt.Person.TrustScore - 10);
            else
                debt.Person.TrustScore = Math.Min(1000, debt.Person.TrustScore + 15);
        }

        var paid = debt.Payments.Where(p => p.VerificationStatus == PaymentVerificationStatus.Approved).Sum(p => p.AmountMinor);
        debt.Status = paid <= 0
            ? DebtStatus.Pending
            : paid >= debt.PrincipalMinor ? DebtStatus.Paid : DebtStatus.Partial;

        await _db.SaveChangesAsync();
        await dbTransaction.CommitAsync();

        if (dto.Status == PaymentVerificationStatus.Approved && debt.Person.TelegramUserId.HasValue && _sender.IsEnabled)
        {
            var remaining = Math.Max(0, debt.PrincipalMinor - paid);
            var currencySymbol = debt.Currency == "USD" ? "$" : "៛";
            // Rough format just for the thank you message
            var amountStr = debt.Currency == "USD" ? $"${payment.AmountMinor / 100m:N2}" : $"{payment.AmountMinor:N0}៛";
            var remainStr = debt.Currency == "USD" ? $"${remaining / 100m:N2}" : $"{remaining:N0}៛";
            
            var message = $"ការទូទាត់របស់អ្នកត្រូវបានទទួលយក (Approved)។\n\nចំនួនទឹកប្រាក់: {amountStr}\nលេខកូដបំណុល: D-{debt.Id:D4}\nនៅខ្វះ: {remainStr}\n\nសូមអរគុណសម្រាប់ការទូទាត់!";
            await _sender.SendTextAsync(debt.Person.TelegramUserId.Value, message);
        }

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
        var paid = debt.Payments.Where(p => p.Id != paymentId && p.VerificationStatus == PaymentVerificationStatus.Approved).Sum(p => p.AmountMinor);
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

        var committedPayments = debt.Payments
            .Where(p => p.VerificationStatus is PaymentVerificationStatus.Approved or PaymentVerificationStatus.Pending)
            .Sum(p => p.AmountMinor);
        if (dto.PrincipalMinor < committedPayments)
            throw new ArgumentException("Principal cannot be less than approved or pending payments");
        if (dto.Direction != debt.Direction && debt.Payments.Any(p =>
                p.VerificationStatus == PaymentVerificationStatus.Approved))
            throw new ArgumentException("Debt direction cannot change after a payment is approved");

        debt.Direction = dto.Direction;
        debt.PrincipalMinor = dto.PrincipalMinor;
        debt.DueDate = dto.DueDate;
        debt.Note = dto.Note;

        // Principal may now be ≤ what's already paid — recompute status accordingly.
        var paid = debt.Payments.Where(p => p.VerificationStatus == PaymentVerificationStatus.Approved).Sum(p => p.AmountMinor);
        debt.Status = paid <= 0
            ? DebtStatus.Pending
            : paid >= debt.PrincipalMinor ? DebtStatus.Paid : DebtStatus.Partial;

        // The principal transaction is the cash side of this debt. Keep it aligned with
        // edits or cash/net-worth reports diverge from the debt ledger.
        if (debt.PrincipalTransactionId is { } principalTxnId)
        {
            var principalTxn = await _db.Transactions.FirstOrDefaultAsync(t =>
                t.Id == principalTxnId && t.UserId == userId);
            if (principalTxn is not null)
            {
                principalTxn.Type = debt.Direction == DebtDirection.Receivable
                    ? TransactionType.Expense : TransactionType.Income;
                principalTxn.AmountMinor = debt.PrincipalMinor;
            }
        }

        await _db.SaveChangesAsync();
        return await GetAsync(userId, id);
    }

    public async Task<IReadOnlyList<DebtDto>?> CreateInstallmentsAsync(long userId, long debtId, CreateInstallmentDto dto)
    {
        if (dto.Count <= 1 || dto.IntervalDays <= 0) throw new ArgumentException("Invalid installment params");

        var debt = await _db.Debts
            .Include(d => d.Person)
            .Include(d => d.Payments)
            .FirstOrDefaultAsync(d => d.Id == debtId && d.UserId == userId);
            
        if (debt is null || debt.Status == DebtStatus.Paid || debt.Status == DebtStatus.Cancelled) 
            return null;

        var paid = debt.Payments.Where(p => p.VerificationStatus == PaymentVerificationStatus.Approved).Sum(p => p.AmountMinor);
        var remaining = Math.Max(0, debt.PrincipalMinor - paid);
        if (remaining <= 0) return null;

        debt.Status = DebtStatus.Cancelled;
        debt.Note = (debt.Note + " [Converted to Installments]").Trim();

        var newDebts = new List<Debt>();
        var partAmount = remaining / dto.Count;
        var remainder = remaining % dto.Count;
        
        var baseDate = debt.DueDate ?? DateTime.UtcNow;

        for (int i = 0; i < dto.Count; i++)
        {
            var amt = partAmount + (i == 0 ? remainder : 0);
            var nd = new Debt
            {
                UserId = userId,
                PersonId = debt.PersonId,
                Direction = debt.Direction,
                PrincipalMinor = amt,
                Currency = debt.Currency,
                DueDate = baseDate.AddDays(dto.IntervalDays * (i + 1)),
                Note = $"បង់រំលស់ {i + 1}/{dto.Count}",
                IsInstallment = true,
                CreatedAt = DateTime.UtcNow
            };
            newDebts.Add(nd);
            _db.Debts.Add(nd);
        }

        await _db.SaveChangesAsync();

        var result = new List<DebtDto>();
        foreach (var nd in newDebts)
        {
            result.Add(MapDebt(nd, debt.Person.Name, 0, debt.Person.TelegramUserId != null, debt.Person.TrustScore, debt.Person.Phone, debt.Person.TelegramUsername));
        }
        return result;
    }

    public async Task<DebtDetailDto?> WriteOffAsync(long userId, long debtId)
    {
        var debt = await _db.Debts
            .Include(d => d.Person)
            .Include(d => d.Payments)
            .FirstOrDefaultAsync(d => d.Id == debtId && d.UserId == userId);
        if (debt is null) return null;

        // Bad-debt write-off: mark uncollectible (drops out of AR) and ding the
        // person's trust score. The record is kept for history (unlike delete).
        debt.Status = DebtStatus.Cancelled;
        var note = debt.Note;
        debt.Note = string.IsNullOrWhiteSpace(note) ? "សរសេរចេញ (write-off)" : $"{note} · សរសេរចេញ (write-off)";
        if (debt.Direction == DebtDirection.Receivable)
            debt.Person.TrustScore = Math.Max(0, debt.Person.TrustScore - 200);
        await _db.SaveChangesAsync();

        return await GetAsync(userId, debtId);
    }

    public async Task<bool> DeleteAsync(long userId, long id)
    {
        var debt = await _db.Debts
            .Include(d => d.Payments)
            .FirstOrDefaultAsync(d => d.Id == id && d.UserId == userId);
        if (debt is null) return false;

        var invoices = await _db.KhqrInvoices.Where(x => x.DebtId == id).ToListAsync();
        _db.KhqrInvoices.RemoveRange(invoices);

        // Reverse the cash-transfer transactions this debt posted: the principal hand-over
        // plus any repayment transactions linked to its payments.
        var txnIds = new List<long>();
        if (debt.PrincipalTransactionId is { } ptxId) txnIds.Add(ptxId);
        txnIds.AddRange(debt.Payments.Where(p => p.TransactionId != null).Select(p => p.TransactionId!.Value));
        if (txnIds.Count > 0)
        {
            var linkedTxns = await _db.Transactions.Where(t => t.UserId == userId && txnIds.Contains(t.Id)).ToListAsync();
            _db.Transactions.RemoveRange(linkedTxns);
        }

        _db.DebtPayments.RemoveRange(debt.Payments);
        _db.Debts.Remove(debt);
        await _db.SaveChangesAsync();
        return true;
    }

    private static DebtDto MapDebt(Debt d, string personName, long paid, bool debtorLinked, int trustScore,
        string? personPhone = null, string? personUsername = null)
    {
        var remaining = Math.Max(0, d.PrincipalMinor - paid);
        
        RiskLevel risk = RiskLevel.Low;
        if (d.Status != DebtStatus.Paid && d.Status != DebtStatus.Cancelled)
        {
            if (d.DueDate.HasValue)
            {
                var diffDays = (d.DueDate.Value.Date - FinanceCalendar.ToLocal(DateTime.UtcNow).Date).TotalDays;
                if (diffDays < 0) risk = RiskLevel.High;
                else if (diffDays <= 3) risk = RiskLevel.Medium;
            }
        }

        return new DebtDto(
            d.Id, d.PersonId, personName, d.Direction,
            new Money(d.PrincipalMinor, d.Currency),
            new Money(paid, d.Currency),
            new Money(remaining, d.Currency),
            d.DueDate, d.Status, d.Note, d.CreatedAt, d.LastRemindedAt,
            debtorLinked, risk, trustScore, d.PenaltyRate, d.IsInstallment,
            personPhone, personUsername);
    }

    private static void EnsurePayableAmount(Debt debt, long amountMinor)
    {
        var approved = debt.Payments
            .Where(p => p.VerificationStatus == PaymentVerificationStatus.Approved)
            .Sum(p => p.AmountMinor);
        var pending = debt.Payments
            .Where(p => p.VerificationStatus == PaymentVerificationStatus.Pending)
            .Sum(p => p.AmountMinor);
        var remaining = debt.PrincipalMinor - approved - pending;
        if (remaining <= 0) throw new ArgumentException("Debt has no remaining balance");
        if (amountMinor > remaining)
            throw new ArgumentException($"Payment exceeds remaining balance ({remaining} {debt.Currency} minor units)");
    }
}
