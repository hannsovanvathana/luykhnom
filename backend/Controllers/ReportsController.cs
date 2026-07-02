using LuyKnhom.Api.Auth;
using LuyKnhom.Api.Dtos;
using LuyKnhom.Api.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace LuyKnhom.Api.Controllers;

[ApiController]
[Authorize]
[Route("api/reports")]
public class ReportsController : ControllerBase
{
    private readonly IReportService _service;

    public ReportsController(IReportService service)
    {
        _service = service;
    }

    [HttpGet("balance-sheet")]
    public async Task<ActionResult<BalanceSheetDto>> GetBalanceSheet([FromQuery] string currency = "KHR")
        => Ok(await _service.GetBalanceSheetAsync(User.GetUserId(), currency));

    [HttpGet("profit-and-loss")]
    public async Task<ActionResult<ProfitAndLossDto>> GetProfitAndLoss(
        [FromQuery] DateTime? start, [FromQuery] DateTime? end, [FromQuery] string currency = "KHR")
    {
        var e = end ?? DateTime.UtcNow;
        var s = start ?? new DateTime(e.Year, e.Month, 1, 0, 0, 0, DateTimeKind.Utc);
        return Ok(await _service.GetProfitAndLossAsync(User.GetUserId(), currency, s, e));
    }

    [HttpGet("today-summary")]
    public async Task<ActionResult<TodaySummaryDto>> GetTodaySummary()
        => Ok(await _service.GetTodaySummaryAsync(User.GetUserId()));
}
