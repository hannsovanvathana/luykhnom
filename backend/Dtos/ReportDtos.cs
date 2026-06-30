using System.Text.Json.Serialization;
using LuyKnhom.Api.Entities;

namespace LuyKnhom.Api.Dtos;

public record BalanceSheetDto(
    Money TotalAssets,
    Money TotalLiabilities,
    Money NetWorth,
    IReadOnlyList<AssetEntryDto> Assets,
    IReadOnlyList<LiabilityEntryDto> Liabilities
);

public record AssetEntryDto(
    string Name,
    string Type, // "Wallet", "ReceivableDebt"
    Money Amount
);

public record LiabilityEntryDto(
    string Name,
    string Type, // "PayableDebt"
    Money Amount
);

public record ProfitAndLossDto(
    DateTime PeriodStart,
    DateTime PeriodEnd,
    Money TotalIncome,
    Money TotalExpense,
    Money NetIncome,
    IReadOnlyList<PlCategoryDto> IncomeByCategory,
    IReadOnlyList<PlCategoryDto> ExpensesByCategory
);

public record PlCategoryDto(
    long CategoryId,
    string CategoryNameKh,
    string CategoryNameEn,
    string Icon,
    Money TotalAmount
);
