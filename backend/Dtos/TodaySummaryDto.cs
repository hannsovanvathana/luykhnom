namespace LuyKnhom.Api.Dtos;

/// <summary>
/// Summary of today's spending for the home screen widget.
/// </summary>
public record TodaySummaryDto(
    long TotalSpentMinor,
    string Currency,
    int TransactionCount,
    IReadOnlyList<CategorySpendingDto> TopCategories,
    decimal UsdToKhrRate,
    IReadOnlyList<TodayCurrencySummaryDto> Currencies
);

public record TodayCurrencySummaryDto(
    string Currency,
    long TotalSpentMinor,
    IReadOnlyList<CategorySpendingDto> TopCategories);

public record CategorySpendingDto(
    string Name,
    long AmountMinor
);
