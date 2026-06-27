namespace LuyKnhom.Api.Dtos;

public record NotificationDto(
    long Id,
    string Title,
    string Message,
    string? ActionUrl,
    bool IsRead,
    DateTime CreatedAt);
