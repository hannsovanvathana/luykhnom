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

public record DebtPaymentDto(long Id, Money Amount, string? KhqrMd5, DateTime PaidAt, string? Note);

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
    bool DebtorLinked);

public record DebtDetailDto(
    DebtDto Debt,
    IReadOnlyList<DebtPaymentDto> Payments);
