using LuyKnhom.Api.Auth;
using LuyKnhom.Api.Dtos;
using LuyKnhom.Api.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace LuyKnhom.Api.Controllers;

[ApiController]
[Authorize]
[Route("api/persons")]
public class PersonsController : ControllerBase
{
    private readonly IPersonService _service;
    public PersonsController(IPersonService service) => _service = service;

    [HttpPost]
    public async Task<ActionResult<PersonDto>> Create([FromBody] CreatePersonDto dto)
    {
        try
        {
            var p = await _service.CreateAsync(User.GetUserId(), dto);
            return CreatedAtAction(nameof(Get), new { id = p.Id }, p);
        }
        catch (ArgumentException ex) { return BadRequest(new { error = ex.Message }); }
    }

    [HttpGet]
    public async Task<ActionResult<IReadOnlyList<PersonDto>>> List()
        => Ok(await _service.ListAsync(User.GetUserId()));

    [HttpGet("{id:long}")]
    public async Task<ActionResult<PersonDto>> Get(long id)
    {
        var p = await _service.GetAsync(User.GetUserId(), id);
        return p is null ? NotFound() : Ok(p);
    }

    [HttpPut("{id:long}")]
    public async Task<ActionResult<PersonDto>> Update(long id, [FromBody] UpdatePersonDto dto)
    {
        try
        {
            var p = await _service.UpdateAsync(User.GetUserId(), id, dto);
            return p is null ? NotFound() : Ok(p);
        }
        catch (ArgumentException ex) { return BadRequest(new { error = ex.Message }); }
    }

    [HttpDelete("{id:long}")]
    public async Task<IActionResult> Delete(long id)
    {
        try
        {
            return await _service.DeleteAsync(User.GetUserId(), id) ? NoContent() : NotFound();
        }
        catch (InvalidOperationException ex) { return Conflict(new { error = ex.Message }); }
    }
}
