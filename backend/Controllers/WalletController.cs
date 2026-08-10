using LuyKnhom.Api.Auth;
using LuyKnhom.Api.Dtos;
using LuyKnhom.Api.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace LuyKnhom.Api.Controllers;

[ApiController]
[Route("api/wallets")]
[Authorize]
public class WalletController : ControllerBase
{
    private readonly IWalletService _service;
    public WalletController(IWalletService service) => _service = service;

    [HttpGet]
    public async Task<ActionResult<IReadOnlyList<WalletDto>>> List()
        => Ok(await _service.ListAsync(User.GetUserId()));

    [HttpGet("overview")]
    public async Task<ActionResult<WalletOverviewDto>> Overview()
        => Ok(await _service.GetOverviewAsync(User.GetUserId()));

    [HttpPost]
    public async Task<ActionResult<WalletDto>> Create([FromBody] CreateWalletDto dto)
    {
        try { return Ok(await _service.CreateAsync(User.GetUserId(), dto)); }
        catch (ArgumentException ex) { return BadRequest(new { error = ex.Message }); }
    }

    [HttpPut("{id:long}")]
    public async Task<ActionResult<WalletDto>> Update(long id, [FromBody] UpdateWalletDto dto)
    {
        try
        {
            var w = await _service.UpdateAsync(User.GetUserId(), id, dto);
            return w is null ? NotFound() : Ok(w);
        }
        catch (ArgumentException ex) { return BadRequest(new { error = ex.Message }); }
    }

    [HttpDelete("{id:long}")]
    public async Task<IActionResult> Delete(long id)
    {
        try { return await _service.DeleteAsync(User.GetUserId(), id) ? NoContent() : NotFound(); }
        catch (ArgumentException ex) { return BadRequest(new { error = ex.Message }); }
    }

    [HttpGet("{id:long}/transactions")]
    public async Task<ActionResult<IReadOnlyList<WalletActivityDto>>> Transactions(long id)
    {
        var txns = await _service.GetTransactionsAsync(User.GetUserId(), id);
        return txns is null ? NotFound() : Ok(txns);
    }

    [HttpPost("transfer")]
    public async Task<ActionResult<TransferDto>> Transfer([FromBody] CreateTransferDto dto)
    {
        try { return Ok(await _service.CreateTransferAsync(User.GetUserId(), dto)); }
        catch (ArgumentException ex) { return BadRequest(new { error = ex.Message }); }
    }

    public class ShareRequest { public string TargetUsername { get; set; } = ""; }

    [HttpPost("{id:long}/share")]
    public async Task<IActionResult> Share(long id, [FromBody] ShareRequest req)
    {
        try
        {
            await _service.ShareAsync(User.GetUserId(), id, req.TargetUsername);
            return Ok();
        }
        catch (ArgumentException ex) { return BadRequest(new { error = ex.Message }); }
    }
}
