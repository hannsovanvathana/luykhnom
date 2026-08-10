namespace LuyKnhom.Api.Dtos;

public record WalletDto(
    long Id,
    string Name,
    string Icon,
    IReadOnlyList<Money> Balances,
    bool IsShared = false);

/// <summary>
/// One consistent wallet snapshot. CashBalances is the user's real cash total across every
/// transaction, while UnassignedBalances explains cash movements that were not linked to a
/// wallet (for example older quick-adds or debt cash flows).
/// </summary>
public record WalletOverviewDto(
    IReadOnlyList<WalletDto> Wallets,
    IReadOnlyList<Money> CashBalances,
    IReadOnlyList<Money> UnassignedBalances);

public record CreateWalletDto(string Name, string Icon, long OpeningBalanceMinor = 0, string Currency = "KHR");

public record UpdateWalletDto(string Name, string Icon);

public record TransferDto(
    long Id,
    long FromWalletId,
    long ToWalletId,
    Money Amount,
    string? Note,
    DateTime OccurredAt);

public record CreateTransferDto(
    long FromWalletId,
    long ToWalletId,
    long AmountMinor,
    string Currency,
    string? Note);

public record WalletActivityDto(
    string Key,
    string Kind,
    Money Amount,
    string? CategoryNameKh,
    string? Note,
    DateTime OccurredAt);
