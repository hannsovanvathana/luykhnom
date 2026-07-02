namespace LuyKnhom.Api.Dtos;

/// <summary>A one-tap quick-log button ("កាហ្វេ 4,000៛"). Amounts are minor units.</summary>
public record PresetDto(string Label, long AmountMinor, string Currency);

/// <summary>Per-user daily-use settings. DailyLimitMinor is in KHR riel (USD spend is
/// converted with the user's rate before comparing).</summary>
public record UserPreferenceDto(
    IReadOnlyList<PresetDto> Presets,
    long? DailyLimitMinor,
    int DigestHour,
    bool EnableDailyDigest);

/// <summary>All fields optional — only provided ones change.</summary>
public record UpdateUserPreferenceDto(
    List<PresetDto>? Presets,
    long? DailyLimitMinor,
    int? DigestHour,
    bool? EnableDailyDigest,
    bool ClearDailyLimit = false);
