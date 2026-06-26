namespace LuyKnhom.Api.Dtos;

public record CreatePersonDto(string Name, string? Phone, string? BakongAccountId, long? TelegramUserId, string? TelegramUsername = null);

public record UpdatePersonDto(string Name, string? Phone, string? BakongAccountId, long? TelegramUserId, string? TelegramUsername = null);

public record PersonDto(long Id, string Name, string? Phone, string? BakongAccountId, long? TelegramUserId, string? TelegramUsername);
