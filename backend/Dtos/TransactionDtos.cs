using LuyKnhom.Api.Entities;

namespace LuyKnhom.Api.Dtos;

public record CreateTransactionDto(
    TransactionType Type,
    long AmountMinor,
    string Currency,
    long? CategoryId,
    string? Note,
    DateTime? OccurredAt,
    decimal? RateSnapshot);

public record UpdateTransactionDto(
    TransactionType Type,
    long AmountMinor,
    string Currency,
    long? CategoryId,
    string? Note,
    DateTime? OccurredAt,
    decimal? RateSnapshot);

public record TransactionDto(
    long Id,
    TransactionType Type,
    Money Amount,
    decimal RateSnapshot,
    long? CategoryId,
    string? CategoryNameKh,
    string? CategoryNameEn,
    string? CategoryIcon,
    string? Note,
    DateTime OccurredAt,
    DateTime CreatedAt);

/// <summary>Totals for one currency within a month.</summary>
public record CurrencySummaryDto(
    string Currency,
    long IncomeMinor,
    long ExpenseMinor,
    long BalanceMinor);

public record MonthlySummaryDto(
    string Month,
    IReadOnlyList<CurrencySummaryDto> Currencies);
