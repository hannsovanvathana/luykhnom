using LuyKnhom.Api.Auth;
using LuyKnhom.Api.Dtos;
using LuyKnhom.Api.Entities;
using LuyKnhom.Api.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace LuyKnhom.Api.Controllers;

[ApiController]
[Authorize]
[Route("api/debts")]
public class DebtsController : ControllerBase
{
    private readonly IDebtService _service;
    public DebtsController(IDebtService service) => _service = service;

    [HttpPost]
    public async Task<ActionResult<DebtDto>> Create([FromBody] CreateDebtDto dto)
    {
        try
        {
            var d = await _service.CreateAsync(User.GetUserId(), dto);
            return CreatedAtAction(nameof(Get), new { id = d.Id }, d);
        }
        catch (ArgumentException ex) { return BadRequest(new { error = ex.Message }); }
    }

    [HttpGet]
    public async Task<ActionResult<IReadOnlyList<DebtDto>>> List(
        [FromQuery] DebtDirection? direction, [FromQuery] DebtStatus? status)
        => Ok(await _service.ListAsync(User.GetUserId(), direction, status));

    [HttpGet("{id:long}")]
    public async Task<ActionResult<DebtDetailDto>> Get(long id)
    {
        var d = await _service.GetAsync(User.GetUserId(), id);
        return d is null ? NotFound() : Ok(d);
    }

    [HttpPost("{id:long}/payments")]
    public async Task<ActionResult<DebtDetailDto>> RecordPayment(long id, [FromBody] RecordPaymentDto dto)
    {
        try
        {
            var d = await _service.RecordPaymentAsync(User.GetUserId(), id, dto);
            return d is null ? NotFound() : Ok(d);
        }
        catch (ArgumentException ex) { return BadRequest(new { error = ex.Message }); }
    }

    [HttpPut("{id:long}")]
    public async Task<ActionResult<DebtDetailDto>> Update(long id, [FromBody] UpdateDebtDto dto)
    {
        try
        {
            var d = await _service.UpdateAsync(User.GetUserId(), id, dto);
            return d is null ? NotFound() : Ok(d);
        }
        catch (ArgumentException ex) { return BadRequest(new { error = ex.Message }); }
    }

    [HttpDelete("{id:long}")]
    public async Task<IActionResult> Delete(long id)
        => await _service.DeleteAsync(User.GetUserId(), id) ? NoContent() : NotFound();
}
