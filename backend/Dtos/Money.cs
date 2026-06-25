namespace LuyKnhom.Api.Dtos;

/// <summary>
/// Money always crosses the API as integer minor units + a 3-letter currency.
/// </summary>
public record Money(long AmountMinor, string Currency);
