using LuyKnhom.Api.Auth;
using LuyKnhom.Api.Dtos;
using LuyKnhom.Api.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace LuyKnhom.Api.Controllers;

[ApiController]
[Authorize]
[Route("api/transactions")]
public class TransactionsController : ControllerBase
{
    private readonly ITransactionService _service;

    public TransactionsController(ITransactionService service) => _service = service;

    [HttpPost]
    public async Task<ActionResult<TransactionDto>> Create([FromBody] CreateTransactionDto dto)
    {
        try
        {
            var created = await _service.CreateAsync(User.GetUserId(), dto);
            return CreatedAtAction(nameof(List), new { month = created.OccurredAt.ToString("yyyy-MM") }, created);
        }
        catch (ArgumentException ex)
        {
            return BadRequest(new { error = ex.Message });
        }
    }

    [HttpGet]
    public async Task<ActionResult<IReadOnlyList<TransactionDto>>> List([FromQuery] string? month)
        => Ok(await _service.ListAsync(User.GetUserId(), month ?? ""));

    [HttpGet("summary")]
    public async Task<ActionResult<MonthlySummaryDto>> Summary([FromQuery] string? month)
        => Ok(await _service.SummaryAsync(User.GetUserId(), month ?? ""));

    [HttpDelete("{id:long}")]
    public async Task<IActionResult> Delete(long id)
        => await _service.DeleteAsync(User.GetUserId(), id) ? NoContent() : NotFound();
}
