using LuyKnhom.Api.Entities;

namespace LuyKnhom.Api.Dtos;

/// <summary>Create a gift. Supply either <paramref name="PersonId"/> (existing contact) or
/// <paramref name="PersonName"/> (looked up / created on the fly).</summary>
public record CreateGiftDto(
    GiftDirection Direction,
    long AmountMinor,
    string Currency,
    SocialEventType EventType,
    long? PersonId,
    string? PersonName,
    string? EventName,
    DateTime? Date,
    string? Note);

public record GiftDto(
    long Id,
    long PersonId,
    string PersonName,
    GiftDirection Direction,
    Money Amount,
    SocialEventType EventType,
    string? EventName,
    DateTime Date,
    string? Note,
    DateTime CreatedAt);

/// <summary>Per-person, per-currency reciprocity: how much you gave vs received and the net.
/// A negative <see cref="NetMinor"/> means you've given more than you've gotten back.</summary>
public record GiftReciprocityDto(
    long PersonId,
    string PersonName,
    string Currency,
    long GivenMinor,
    long ReceivedMinor,
    long NetMinor,
    DateTime? LastGiftDate);
