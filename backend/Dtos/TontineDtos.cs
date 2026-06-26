namespace LuyKnhom.Api.Dtos;

public record TontineMemberDto(
    long Id,
    string Name,
    int PayoutOrder,
    bool HasReceivedPayout);

public record TontineDto(
    long Id,
    string Name,
    Money Contribution,
    Money PotPerRound,
    int IntervalDays,
    DateTime StartDate,
    int CurrentRound,
    int MemberCount,
    bool IsComplete,
    string? NextRecipient,
    DateTime? NextDueDate,
    IReadOnlyList<TontineMemberDto> Members);

public record CreateTontineDto(
    string Name,
    long ContributionMinor,
    string Currency,
    int IntervalDays,
    DateTime StartDate,
    List<string> MemberNames);
