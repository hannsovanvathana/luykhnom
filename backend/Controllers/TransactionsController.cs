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
    private readonly IAiService _ai;

    public TransactionsController(ITransactionService service, IAiService ai) 
    {
        _service = service;
        _ai = ai;
    }

    public class ScanRequest { public string Base64Image { get; set; } = ""; }

    [HttpPost("scan")]
    public async Task<ActionResult<CreateTransactionDto>> Scan([FromBody] ScanRequest req)
    {
        var parsed = await _ai.ParseReceiptAsync(req.Base64Image, HttpContext.RequestAborted);
        if (parsed is null) return BadRequest(new { error = "Could not parse receipt." });
        
        return Ok(new CreateTransactionDto(
            parsed.Type, parsed.AmountMinor, parsed.Currency, null, parsed.Keyword, DateTime.UtcNow, null
        ));
    }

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

    [HttpGet("{id:long}")]
    public async Task<ActionResult<TransactionDto>> Get(long id)
    {
        var t = await _service.GetAsync(User.GetUserId(), id);
        return t is null ? NotFound() : Ok(t);
    }

    [HttpPut("{id:long}")]
    public async Task<ActionResult<TransactionDto>> Update(long id, [FromBody] UpdateTransactionDto dto)
    {
        try
        {
            var t = await _service.UpdateAsync(User.GetUserId(), id, dto);
            return t is null ? NotFound() : Ok(t);
        }
        catch (ArgumentException ex) { return BadRequest(new { error = ex.Message }); }
    }

    [HttpDelete("{id:long}")]
    public async Task<IActionResult> Delete(long id)
        => await _service.DeleteAsync(User.GetUserId(), id) ? NoContent() : NotFound();
}
