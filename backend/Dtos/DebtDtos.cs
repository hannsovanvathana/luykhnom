using LuyKnhom.Api.Entities;

namespace LuyKnhom.Api.Dtos;

public record CreateDebtDto(
    long PersonId,
    DebtDirection Direction,
    long PrincipalMinor,
    string Currency,
    DateTime? DueDate,
    string? Note);

public record UpdateDebtDto(
    DebtDirection Direction,
    long PrincipalMinor,
    DateTime? DueDate,
    string? Note);

public record RecordPaymentDto(long AmountMinor, string Currency, string? Note, string? KhqrMd5);

public record SubmitProofDto(long AmountMinor, string Currency, string ReceiptImageBase64, string? Note);
public record VerifyPaymentDto(PaymentVerificationStatus Status);

public record DebtPaymentDto(long Id, Money Amount, string? KhqrMd5, DateTime PaidAt, string? Note, PaymentVerificationStatus VerificationStatus, string? ReceiptImage);

public record DebtDto(
    long Id,
    long PersonId,
    string PersonName,
    DebtDirection Direction,
    Money Principal,
    Money Paid,
    Money Remaining,
    DateTime? DueDate,
    DebtStatus Status,
    string? Note,
    DateTime CreatedAt,
    DateTime? LastRemindedAt,
    bool DebtorLinked,
    RiskLevel Risk,
    int TrustScore,
    decimal PenaltyRate,
    bool IsInstallment,
    string? PersonPhone = null,
    string? PersonTelegramUsername = null);

public record DebtDetailDto(
    DebtDto Debt,
    IReadOnlyList<DebtPaymentDto> Payments);

public record CreateInstallmentDto(
    int Count,
    int IntervalDays);

public enum RiskLevel { Low, Medium, High }

public record DebtDashboardDto(
    Money TotalPeopleOweMe,
    Money TotalIOweOthers,
    Money CollectedThisMonth,
    Money OutstandingBalance,
    Money OverdueDebts,
    Money TotalIncomeFromDebtCollection,
    Money TotalExpenseFromDebtRepayment);
