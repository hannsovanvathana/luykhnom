using LuyKnhom.Api.Auth;
using LuyKnhom.Api.Dtos;
using LuyKnhom.Api.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace LuyKnhom.Api.Controllers;

[ApiController]
[Authorize]
[Route("api/gifts")]
public class GiftsController : ControllerBase
{
    private readonly IGiftService _service;

    public GiftsController(IGiftService service) => _service = service;

    [HttpPost]
    public async Task<ActionResult<GiftDto>> Create([FromBody] CreateGiftDto dto)
    {
        try
        {
            var g = await _service.CreateAsync(User.GetUserId(), dto);
            return Ok(g);
        }
        catch (ArgumentException ex) { return BadRequest(new { error = ex.Message }); }
    }

    [HttpGet]
    public async Task<ActionResult<IReadOnlyList<GiftDto>>> List([FromQuery] long? personId)
        => Ok(await _service.ListAsync(User.GetUserId(), personId));

    [HttpGet("reciprocity")]
    public async Task<ActionResult<IReadOnlyList<GiftReciprocityDto>>> Reciprocity()
        => Ok(await _service.GetReciprocityAsync(User.GetUserId()));

    [HttpDelete("{id:long}")]
    public async Task<IActionResult> Delete(long id)
        => await _service.DeleteAsync(User.GetUserId(), id) ? NoContent() : NotFound();
}
