namespace LuyKnhom.Api.Dtos;

public record TelegramLoginRequest(string InitData);

public record AuthResponse(string Token, UserDto User);

public record UserDto(long Id, string DisplayName, string? Username, string? BakongAccountId, bool RoastMode, int XP, int Level, decimal UsdToKhrRate);
