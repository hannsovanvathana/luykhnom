namespace LuyKnhom.Api.Dtos;

public record GoalDto(
    long Id,
    string Title,
    long TargetAmountMinor,
    long CurrentAmountMinor,
    string Currency,
    DateTime CreatedAt,
    DateTime? TargetDate);

public record CreateGoalDto(
    string Title,
    long TargetAmountMinor,
    string Currency,
    DateTime? TargetDate);

public record UpdateGoalDto(
    string Title,
    long TargetAmountMinor,
    long CurrentAmountMinor,
    DateTime? TargetDate);
