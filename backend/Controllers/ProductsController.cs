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
    private readonly IProductImageEnhancer _enhancer;

    public ProductsController(IProductService service, IProductImageEnhancer enhancer)
    {
        _service = service;
        _enhancer = enhancer;
    }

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
    public Task<IActionResult> GetImage(long id) => GetImageAt(id, 0);

    /// <summary>Fetch a product photo by slot index (0 = primary, 1, 2).</summary>
    [HttpGet("{id:long}/image/{index:int}")]
    public async Task<IActionResult> GetImageAt(long id, int index)
    {
        var img = await _service.GetImageAsync(User.GetUserId(), id, index, HttpContext.RequestAborted);
        return img is null ? NotFound() : File(img.Value.Data, img.Value.ContentType);
    }

    /// <summary>Enhance an uploaded product photo to a clean white-background studio image.</summary>
    [HttpPost("enhance-image")]
    public async Task<ActionResult<EnhanceImageResultDto>> EnhanceImage([FromBody] EnhanceImageDto dto)
    {
        if (!_enhancer.IsEnabled)
            return StatusCode(503, new { error = "AI image enhancement is not configured." });
        if (string.IsNullOrWhiteSpace(dto.Base64Image))
            return BadRequest(new { error = "No image provided." });

        byte[] raw;
        try { raw = Convert.FromBase64String(dto.Base64Image); }
        catch (FormatException) { return BadRequest(new { error = "Invalid image." }); }

        var enhanced = await _enhancer.EnhanceAsync(raw, HttpContext.RequestAborted);
        return enhanced is null
            ? StatusCode(502, new { error = "Enhancement failed. Please try again." })
            : Ok(new EnhanceImageResultDto(Convert.ToBase64String(enhanced)));
    }

    /// <summary>One-tap: log an expense at the product's saved price/category.</summary>
    [HttpPost("{id:long}/log")]
    public async Task<ActionResult<TransactionDto>> Log(long id)
    {
        var tx = await _service.LogAsync(User.GetUserId(), id, HttpContext.RequestAborted);
        return tx is null ? NotFound() : Ok(tx);
    }
}
