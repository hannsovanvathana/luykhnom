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
    private readonly Services.Bot.IDebtReminderService _reminder;

    public DebtsController(IDebtService service, Services.Bot.IDebtReminderService reminder)
    {
        _service = service;
        _reminder = reminder;
    }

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

    [HttpGet("dashboard")]
    public async Task<ActionResult<DebtDashboardDto>> Dashboard([FromQuery] string currency = "KHR")
        => Ok(await _service.GetDashboardAsync(User.GetUserId(), currency));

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

    [HttpPost("{id:long}/proofs")]
    public async Task<ActionResult<DebtDetailDto>> SubmitProof(long id, [FromBody] SubmitProofDto dto)
    {
        try
        {
            var d = await _service.SubmitProofAsync(User.GetUserId(), id, dto);
            return d is null ? NotFound() : Ok(d);
        }
        catch (ArgumentException ex) { return BadRequest(new { error = ex.Message }); }
    }

    [HttpPut("{id:long}/payments/{paymentId:long}/verify")]
    public async Task<ActionResult<DebtDetailDto>> VerifyPayment(long id, long paymentId, [FromBody] VerifyPaymentDto dto)
    {
        try
        {
            var d = await _service.VerifyPaymentAsync(User.GetUserId(), id, paymentId, dto);
            return d is null ? NotFound() : Ok(d);
        }
        catch (InvalidOperationException ex) { return BadRequest(new { error = ex.Message }); }
    }

    [HttpDelete("{id:long}/payments/{paymentId:long}")]
    public async Task<ActionResult<DebtDetailDto>> DeletePayment(long id, long paymentId)
    {
        try
        {
            var d = await _service.DeletePaymentAsync(User.GetUserId(), id, paymentId);
            return d is null ? NotFound() : Ok(d);
        }
        catch (InvalidOperationException ex)
        {
            return BadRequest(new { error = ex.Message });
        }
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

    [HttpPost("{id:long}/remind")]
    public async Task<ActionResult<Services.Bot.ReminderResult>> Remind(long id)
    {
        var r = await _reminder.RemindAsync(User.GetUserId(), id, manual: true);
        return r.Channel == Services.Bot.ReminderChannel.Skipped
            ? BadRequest(new { error = r.Message })
            : Ok(r);
    }
    
    [HttpPost("collect-all")]
    public async Task<IActionResult> CollectAll()
    {
        var userId = User.GetUserId();
        var debts = await _service.ListAsync(userId, DebtDirection.Receivable, null);
        var unpaidDebts = debts.Where(d => d.Status != DebtStatus.Paid).ToList();
        int sentCount = 0;
        foreach (var d in unpaidDebts)
        {
            var r = await _reminder.RemindAsync(userId, d.Id, manual: true);
            if (r.Channel == Services.Bot.ReminderChannel.DebtorTelegram)
            {
                sentCount++;
                await Task.Delay(1000); // 1-second delay to prevent flood limit
            }
        }
        return Ok(new { message = $"បានផ្ញើសាររំលឹកទៅកាន់ {sentCount} នាក់។" });
    }
    
    [HttpPost("{id:long}/installments")]
    public async Task<ActionResult<IEnumerable<DebtDto>>> CreateInstallments(long id, CreateInstallmentDto dto)
    {
        var result = await _service.CreateInstallmentsAsync(User.GetUserId(), id, dto);
        return result is null ? NotFound() : Ok(result);
    }

    /// <summary>Bad-debt write-off: mark an uncollectible receivable, keeping the record.</summary>
    [HttpPost("{id:long}/write-off")]
    public async Task<ActionResult<DebtDetailDto>> WriteOff(long id)
    {
        var result = await _service.WriteOffAsync(User.GetUserId(), id);
        return result is null ? NotFound() : Ok(result);
    }
}
