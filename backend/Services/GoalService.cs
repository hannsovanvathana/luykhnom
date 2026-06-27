using LuyKnhom.Api.Data;
using LuyKnhom.Api.Dtos;
using LuyKnhom.Api.Entities;
using Microsoft.EntityFrameworkCore;

namespace LuyKnhom.Api.Services;

public interface IGoalService
{
    Task<GoalDto> CreateAsync(long userId, CreateGoalDto dto);
    Task<IReadOnlyList<GoalDto>> ListAsync(long userId);
    Task<GoalDto?> UpdateAsync(long userId, long id, UpdateGoalDto dto);
    Task<bool> DeleteAsync(long userId, long id);
}

public class GoalService : IGoalService
{
    private readonly AppDbContext _db;

    public GoalService(AppDbContext db)
    {
        _db = db;
    }

    public async Task<GoalDto> CreateAsync(long userId, CreateGoalDto dto)
    {
        var goal = new Goal
        {
            UserId = userId,
            Title = dto.Title.Trim(),
            TargetAmountMinor = dto.TargetAmountMinor,
            CurrentAmountMinor = 0,
            Currency = dto.Currency,
            TargetDate = dto.TargetDate
        };

        _db.Goals.Add(goal);
        await _db.SaveChangesAsync();

        return Map(goal);
    }

    public async Task<IReadOnlyList<GoalDto>> ListAsync(long userId)
    {
        var goals = await _db.Goals
            .Where(g => g.UserId == userId)
            .OrderByDescending(g => g.CreatedAt)
            .ToListAsync();

        return goals.Select(Map).ToList();
    }

    public async Task<GoalDto?> UpdateAsync(long userId, long id, UpdateGoalDto dto)
    {
        var goal = await _db.Goals.FirstOrDefaultAsync(g => g.UserId == userId && g.Id == id);
        if (goal == null) return null;

        goal.Title = dto.Title.Trim();
        goal.TargetAmountMinor = dto.TargetAmountMinor;
        goal.CurrentAmountMinor = dto.CurrentAmountMinor;
        goal.TargetDate = dto.TargetDate;

        await _db.SaveChangesAsync();
        return Map(goal);
    }

    public async Task<bool> DeleteAsync(long userId, long id)
    {
        var goal = await _db.Goals.FirstOrDefaultAsync(g => g.UserId == userId && g.Id == id);
        if (goal == null) return false;

        _db.Goals.Remove(goal);
        await _db.SaveChangesAsync();
        return true;
    }

    private static GoalDto Map(Goal g)
    {
        return new GoalDto(
            g.Id,
            g.Title,
            g.TargetAmountMinor,
            g.CurrentAmountMinor,
            g.Currency,
            g.CreatedAt,
            g.TargetDate);
    }
}
