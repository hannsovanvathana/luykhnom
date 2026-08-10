using LuyKnhom.Api.Entities;

namespace LuyKnhom.Api.Dtos;

public record ReceiptItemDto(string Name, long PriceMinor);

public record ReceiptParsedResultDto(
    string MerchantName,
    long TotalAmountMinor,
    string Currency,
    List<ReceiptItemDto> Items,
    string? SuggestedCategory = null,  // category name the AI picked from the user's own list
    long? SuggestedCategoryId = null   // resolved server-side, never by the AI
);

public record CreateTransactionDto(
    TransactionType Type,
    long AmountMinor,
    string Currency,
    long? CategoryId,
    string? Note,
    DateTime? OccurredAt,
    decimal? RateSnapshot,
    long? WalletId = null,
    double? Latitude = null,
    double? Longitude = null,
    string? PlaceName = null);

public record UpdateTransactionDto(
    TransactionType Type,
    long AmountMinor,
    string Currency,
    long? CategoryId,
    string? Note,
    DateTime? OccurredAt,
    decimal? RateSnapshot,
    long? WalletId = null,
    double? Latitude = null,
    double? Longitude = null,
    string? PlaceName = null);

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
    DateTime CreatedAt,
    long? WalletId,
    double? Latitude,
    double? Longitude,
    bool IsTransfer = false,
    string? PlaceName = null,
    string? SourceKind = null,
    bool CanEdit = true,
    bool CanDelete = true);

/// <summary>Totals for one currency within a month.</summary>
public record CurrencySummaryDto(
    string Currency,
    long IncomeMinor,
    long ExpenseMinor,
    long BalanceMinor);

public record MonthlySummaryDto(
    string Month,
    IReadOnlyList<CurrencySummaryDto> Currencies);

public record RecurringBillDto(
    string Name,
    long AmountMinor,
    string Currency,
    long? CategoryId,
    int DaysSinceLastPaid,
    long EstimatedMonthlyCostMinor);

public record CashFlowProjectionDto(
    long TotalBalanceKhr,
    long TotalUpcomingBillsKhr,
    long SafeToSpendKhr,
    decimal UsdToKhrRate,
    IReadOnlyList<RecurringBillDto> UpcomingBills);
