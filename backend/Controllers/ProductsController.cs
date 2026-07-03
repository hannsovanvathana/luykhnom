using LuyKnhom.Api.Auth;
using LuyKnhom.Api.Dtos;
using LuyKnhom.Api.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace LuyKnhom.Api.Controllers;

[ApiController]
[Authorize]
[Route("api/products")]
public class ProductsController : ControllerBase
{
    private readonly IProductService _service;

    public ProductsController(IProductService service) => _service = service;

    [HttpGet]
    public async Task<ActionResult<IReadOnlyList<ProductDto>>> List()
        => Ok(await _service.ListAsync(User.GetUserId(), HttpContext.RequestAborted));

    [HttpPost]
    public async Task<ActionResult<ProductDto>> Create([FromBody] SaveProductDto dto)
    {
        try { return Ok(await _service.CreateAsync(User.GetUserId(), dto, HttpContext.RequestAborted)); }
        catch (ArgumentException ex) { return BadRequest(new { error = ex.Message }); }
    }

    [HttpPut("{id:long}")]
    public async Task<ActionResult<ProductDto>> Update(long id, [FromBody] SaveProductDto dto)
    {
        try
        {
            var updated = await _service.UpdateAsync(User.GetUserId(), id, dto, HttpContext.RequestAborted);
            return updated is null ? NotFound() : Ok(updated);
        }
        catch (ArgumentException ex) { return BadRequest(new { error = ex.Message }); }
    }

    [HttpDelete("{id:long}")]
    public async Task<IActionResult> Delete(long id)
        => await _service.DeleteAsync(User.GetUserId(), id, HttpContext.RequestAborted) ? NoContent() : NotFound();

    [HttpGet("{id:long}/image")]
    public async Task<IActionResult> GetImage(long id)
    {
        var img = await _service.GetImageAsync(User.GetUserId(), id, HttpContext.RequestAborted);
        return img is null ? NotFound() : File(img.Value.Data, img.Value.ContentType);
    }

    /// <summary>One-tap: log an expense at the product's saved price/category.</summary>
    [HttpPost("{id:long}/log")]
    public async Task<ActionResult<TransactionDto>> Log(long id)
    {
        var tx = await _service.LogAsync(User.GetUserId(), id, HttpContext.RequestAborted);
        return tx is null ? NotFound() : Ok(tx);
    }
}
