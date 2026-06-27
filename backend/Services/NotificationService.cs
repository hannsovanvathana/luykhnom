using LuyKnhom.Api.Data;
using LuyKnhom.Api.Dtos;
using LuyKnhom.Api.Entities;
using Microsoft.EntityFrameworkCore;

namespace LuyKnhom.Api.Services;

public interface INotificationService
{
    Task<IReadOnlyList<NotificationDto>> ListAsync(long userId);
    Task<bool> MarkAsReadAsync(long userId, long notificationId);
    Task<NotificationDto> CreateAsync(long userId, string title, string message, string? actionUrl);
}

public class NotificationService : INotificationService
{
    private readonly AppDbContext _db;

    public NotificationService(AppDbContext db) => _db = db;

    public async Task<IReadOnlyList<NotificationDto>> ListAsync(long userId)
    {
        return await _db.Notifications
            .Where(n => n.UserId == userId)
            .OrderByDescending(n => n.CreatedAt)
            .Select(n => new NotificationDto(
                n.Id,
                n.Title,
                n.Message,
                n.ActionUrl,
                n.IsRead,
                n.CreatedAt))
            .ToListAsync();
    }

    public async Task<bool> MarkAsReadAsync(long userId, long notificationId)
    {
        var n = await _db.Notifications.FirstOrDefaultAsync(x => x.Id == notificationId && x.UserId == userId);
        if (n is null) return false;

        n.IsRead = true;
        await _db.SaveChangesAsync();
        return true;
    }

    public async Task<NotificationDto> CreateAsync(long userId, string title, string message, string? actionUrl)
    {
        var n = new Notification
        {
            UserId = userId,
            Title = title,
            Message = message,
            ActionUrl = actionUrl,
            IsRead = false,
            CreatedAt = DateTime.UtcNow
        };

        _db.Notifications.Add(n);
        await _db.SaveChangesAsync();

        return new NotificationDto(n.Id, n.Title, n.Message, n.ActionUrl, n.IsRead, n.CreatedAt);
    }
}
