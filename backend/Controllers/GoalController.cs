using LuyKnhom.Api.Auth;
using LuyKnhom.Api.Dtos;
using LuyKnhom.Api.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace LuyKnhom.Api.Controllers;

[ApiController]
[Route("api/goals")]
[Authorize]
public class GoalController : ControllerBase
{
    private readonly IGoalService _goalService;

    public GoalController(IGoalService goalService)
    {
        _goalService = goalService;
    }

    [HttpGet]
    public async Task<ActionResult<IReadOnlyList<GoalDto>>> List()
    {
        return Ok(await _goalService.ListAsync(User.GetUserId()));
    }

    [HttpPost]
    public async Task<ActionResult<GoalDto>> Create([FromBody] CreateGoalDto dto)
    {
        if (string.IsNullOrWhiteSpace(dto.Title) || dto.TargetAmountMinor <= 0)
            return BadRequest();
            
        try
        {
            var goal = await _goalService.CreateAsync(User.GetUserId(), dto);
            return Ok(goal);
        }
        catch (ArgumentException ex) { return BadRequest(new { error = ex.Message }); }
    }

    [HttpPut("{id:long}")]
    public async Task<ActionResult<GoalDto>> Update(long id, [FromBody] UpdateGoalDto dto)
    {
        if (string.IsNullOrWhiteSpace(dto.Title) || dto.TargetAmountMinor <= 0)
            return BadRequest();

        try
        {
            var goal = await _goalService.UpdateAsync(User.GetUserId(), id, dto);
            if (goal == null) return NotFound();
            return Ok(goal);
        }
        catch (ArgumentException ex) { return BadRequest(new { error = ex.Message }); }
    }

    [HttpDelete("{id:long}")]
    public async Task<ActionResult> Delete(long id)
    {
        var ok = await _goalService.DeleteAsync(User.GetUserId(), id);
        if (!ok) return NotFound();
        return NoContent();
    }
}
