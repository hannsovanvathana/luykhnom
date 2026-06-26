using LuyKnhom.Api.Auth;
using LuyKnhom.Api.Dtos;
using LuyKnhom.Api.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace LuyKnhom.Api.Controllers;

[ApiController]
[Route("api/tontines")]
[Authorize]
public class TontineController : ControllerBase
{
    private readonly ITontineService _service;
    public TontineController(ITontineService service) => _service = service;

    [HttpGet]
    public async Task<ActionResult<IReadOnlyList<TontineDto>>> List()
        => Ok(await _service.ListAsync(User.GetUserId()));

    [HttpGet("{id:long}")]
    public async Task<ActionResult<TontineDto>> Get(long id)
    {
        var t = await _service.GetAsync(User.GetUserId(), id);
        return t is null ? NotFound() : Ok(t);
    }

    [HttpPost]
    public async Task<ActionResult<TontineDto>> Create([FromBody] CreateTontineDto dto)
    {
        try
        {
            var t = await _service.CreateAsync(User.GetUserId(), dto);
            return CreatedAtAction(nameof(Get), new { id = t.Id }, t);
        }
        catch (ArgumentException ex) { return BadRequest(new { error = ex.Message }); }
    }

    [HttpPost("{id:long}/advance")]
    public async Task<ActionResult<TontineDto>> Advance(long id)
    {
        var t = await _service.AdvanceRoundAsync(User.GetUserId(), id);
        return t is null ? NotFound() : Ok(t);
    }

    [HttpDelete("{id:long}")]
    public async Task<IActionResult> Delete(long id)
        => await _service.DeleteAsync(User.GetUserId(), id) ? NoContent() : NotFound();
}
