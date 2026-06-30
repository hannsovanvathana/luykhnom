using LuyKnhom.Api.Auth;
using LuyKnhom.Api.Dtos;
using LuyKnhom.Api.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace LuyKnhom.Api.Controllers;

[ApiController]
[Authorize]
public class KhqrController : ControllerBase
{
    private readonly IKhqrService _service;
    private readonly IKhqrSettlementService _settlement;
    public KhqrController(IKhqrService service, IKhqrSettlementService settlement)
    {
        _service = service;
        _settlement = settlement;
    }

    /// <summary>Generate a KHQR invoice for a debt's remaining amount.</summary>
    [HttpPost("api/debts/{id:long}/khqr")]
    public async Task<ActionResult<KhqrResultDto>> GenerateForDebt(long id)
    {
        try
        {
            return Ok(await _service.GenerateForDebtAsync(User.GetUserId(), id));
        }
        catch (ArgumentException ex) { return NotFound(new { error = ex.Message }); }
        catch (InvalidOperationException ex) { return BadRequest(new { error = ex.Message }); }
    }

    /// <summary>Generate a standalone "collect money" KHQR for an amount (or open
    /// amount when amountMinor is 0/absent), using the user's Bakong account.</summary>
    [HttpPost("api/khqr/generate")]
    public async Task<ActionResult<KhqrResultDto>> Generate([FromBody] GenerateKhqrDto dto)
    {
        try
        {
            return Ok(await _service.GenerateAsync(User.GetUserId(), dto.AmountMinor, dto.Currency ?? "KHR"));
        }
        catch (ArgumentException ex) { return NotFound(new { error = ex.Message }); }
        catch (InvalidOperationException ex) { return BadRequest(new { error = ex.Message }); }
    }

    /// <summary>Return the QR as a PNG image.</summary>
    [HttpGet("api/khqr/{invoiceId:long}/image")]
    public async Task<IActionResult> Image(long invoiceId)
    {
        var png = await _service.GetImageAsync(User.GetUserId(), invoiceId);
        return png is null ? NotFound() : File(png, "image/png");
    }

    /// <summary>
    /// Live invoice status. Does an on-demand Bakong check and settles if paid, so the
    /// app sees "Paid" the moment the debtor pays (the polling job is the background safety net).
    /// </summary>
    [HttpGet("api/khqr/{invoiceId:long}/status")]
    public async Task<ActionResult<KhqrStatusDto>> Status(long invoiceId)
    {
        var status = await _settlement.CheckAndSettleAsync(invoiceId, User.GetUserId());
        return status is null ? NotFound() : Ok(new KhqrStatusDto(invoiceId, status.Value.ToString()));
    }

    /// <summary>
    /// Owner manually confirms they received the payment. The fallback when Bakong
    /// auto-confirm isn't available (per hard rule 6 it only works KH-hosted).
    /// </summary>
    [HttpPost("api/khqr/{invoiceId:long}/confirm")]
    public async Task<ActionResult<KhqrStatusDto>> Confirm(long invoiceId)
    {
        var status = await _settlement.ConfirmManuallyAsync(invoiceId, User.GetUserId());
        return status is null
            ? NotFound(new { error = "Invoice not found." })
            : Ok(new KhqrStatusDto(invoiceId, status.Value.ToString()));
    }
}
