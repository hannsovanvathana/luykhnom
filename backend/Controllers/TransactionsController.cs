using LuyKnhom.Api.Auth;
using LuyKnhom.Api.Data;
using LuyKnhom.Api.Dtos;
using LuyKnhom.Api.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using LuyKnhom.Api.Entities;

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

    /// <summary>The user's expense categories — given to the AI so it can pick one from the image.</summary>
    private async Task<List<Category>> ExpenseCategoriesAsync(AppDbContext db)
    {
        var userId = User.GetUserId();
        return await db.Categories
            .Where(c => (c.UserId == null || c.UserId == userId) && c.Type == TransactionType.Expense)
            .ToListAsync(HttpContext.RequestAborted);
    }

    [HttpPost("scan")]
    public async Task<ActionResult<CreateTransactionDto>> Scan(
        [FromBody] ScanRequest req, [FromServices] AppDbContext db)
    {
        var cats = await ExpenseCategoriesAsync(db);
        var products = await UserProductsAsync(db);
        // Product match is AUTHORITATIVE and runs in parallel with the receipt parse: if the
        // photo IS a taught product, return that — don't let the receipt parser misread a single
        // product as a receipt. Falls through to receipt parsing when nothing matches.
        var identifyTask = StartIdentifyAsync(req.Base64Image, products);
        var receiptTask = _ai.ParseReceiptAsync(req.Base64Image, CategoryNameMatcher.ToPromptNames(cats), HttpContext.RequestAborted);

        var product = ToProductResult(await identifyTask, products, cats);
        if (product is not null)
            return Ok(new CreateTransactionDto(
                TransactionType.Expense, product.TotalAmountMinor, product.Currency,
                product.SuggestedCategoryId, product.MerchantName, DateTime.UtcNow, null));

        var parsed = await receiptTask;
        if (parsed is null) return BadRequest(new { error = "Could not parse receipt." });

        var category = CategoryNameMatcher.Match(cats, parsed.Category);
        return Ok(new CreateTransactionDto(
            parsed.Type, parsed.AmountMinor, parsed.Currency, category?.Id, parsed.Keyword, DateTime.UtcNow, null
        ));
    }

    [HttpPost("scan-items")]
    public async Task<ActionResult<ReceiptParsedResultDto>> ScanItems(
        [FromBody] ScanRequest req, [FromServices] AppDbContext db)
    {
        var cats = await ExpenseCategoriesAsync(db);
        var products = await UserProductsAsync(db);
        // Product match is AUTHORITATIVE — see the Scan endpoint comment.
        var identifyTask = StartIdentifyAsync(req.Base64Image, products);
        var receiptTask = _ai.ParseReceiptItemsAsync(req.Base64Image, CategoryNameMatcher.ToPromptNames(cats), HttpContext.RequestAborted);

        var product = ToProductResult(await identifyTask, products, cats);
        if (product is not null) return Ok(product);

        var parsed = await receiptTask;
        if (parsed is null) return BadRequest(new { error = "Could not parse receipt items." });

        var category = CategoryNameMatcher.Match(cats, parsed.SuggestedCategory);
        return Ok(parsed with { SuggestedCategory = category?.NameKh ?? parsed.SuggestedCategory, SuggestedCategoryId = category?.Id });
    }

    private sealed record ProductBrief(string Name, long PriceMinor, string Currency, long? CategoryId, byte[]? Photo);

    private async Task<List<ProductBrief>> UserProductsAsync(AppDbContext db)
    {
        var userId = User.GetUserId();
        return await db.Products.AsNoTracking()
            .Where(p => p.UserId == userId)
            .OrderByDescending(p => p.UpdatedAt)   // most-recent products win under the photo cap
            .Select(p => new ProductBrief(p.Name, p.PriceMinor, p.Currency, p.CategoryId, p.ImageData))
            .ToListAsync(HttpContext.RequestAborted);
    }

    /// <summary>Kicks off (does not await) the AI product match. Never throws —
    /// a failed identify just means "no match", the receipt path still answers.
    /// Prefers VISUAL matching against each product's stored photo (so a new photo of
    /// the same item still matches); falls back to name-only for photo-less products.</summary>
    private async Task<string?> StartIdentifyAsync(string base64Image, List<ProductBrief> products)
    {
        if (products.Count == 0) return null;
        try
        {
            var withPhotos = products
                .Where(p => p.Photo is { Length: > 0 })
                .Select(p => (p.Name, p.Photo!))
                .ToList();
            if (withPhotos.Count > 0)
            {
                var visual = await _ai.IdentifyProductByPhotosAsync(
                    Convert.FromBase64String(base64Image), withPhotos, HttpContext.RequestAborted);
                if (visual is not null) return visual;
            }

            var nameOnly = products.Where(p => p.Photo is not { Length: > 0 }).Select(p => p.Name).ToList();
            if (nameOnly.Count > 0)
                return await _ai.IdentifyProductAsync(base64Image, nameOnly, HttpContext.RequestAborted);
            return null;
        }
        catch { return null; }
    }

    private static ReceiptParsedResultDto? ToProductResult(
        string? matchName, List<ProductBrief> products, List<Category> cats)
    {
        var product = matchName is null ? null : products.FirstOrDefault(p => p.Name == matchName);
        if (product is null) return null;

        var category = product.CategoryId is { } cid ? cats.FirstOrDefault(c => c.Id == cid) : null;
        return new ReceiptParsedResultDto(
            product.Name, product.PriceMinor, product.Currency,
            new List<ReceiptItemDto> { new(product.Name, product.PriceMinor) },
            category?.NameKh, category?.Id);
    }

    /// <summary>Attach (or replace) the receipt photo on a transaction. The server
    /// compresses to max 1280px JPEG before storing — send whatever you have.</summary>
    [HttpPost("{id:long}/image")]
    public async Task<IActionResult> AttachImage(
        long id, [FromBody] ScanRequest req, [FromServices] ITransactionImageService images)
    {
        byte[] bytes;
        try { bytes = Convert.FromBase64String(req.Base64Image); }
        catch (FormatException) { return BadRequest(new { error = "Invalid base64 image" }); }

        var ok = await images.AttachAsync(User.GetUserId(), id, bytes, HttpContext.RequestAborted);
        return ok ? NoContent() : BadRequest(new { error = "Could not store image" });
    }

    [HttpGet("{id:long}/image")]
    public async Task<IActionResult> GetImage(long id, [FromServices] ITransactionImageService images)
    {
        var img = await images.GetAsync(User.GetUserId(), id, HttpContext.RequestAborted);
        return img is null ? NotFound() : File(img.Value.Data, img.Value.ContentType);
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
    public async Task<ActionResult<IReadOnlyList<TransactionDto>>> List([FromQuery] string? month, [FromQuery] string? query)
        => Ok(await _service.ListAsync(User.GetUserId(), month ?? "", query));

    [HttpGet("export")]
    public async Task<IActionResult> Export([FromQuery] string? month)
    {
        var txs = await _service.ListAsync(User.GetUserId(), month ?? "");
        var sb = new System.Text.StringBuilder();
        sb.AppendLine("Date,Type,Category,Amount,Currency,Note");
        
        foreach (var t in txs)
        {
            var date = t.OccurredAt.ToString("yyyy-MM-dd HH:mm");
            var type = t.Type == TransactionType.Income ? "Income" : "Expense";
            var cat = $"\"{t.CategoryNameKh ?? ""}\"";
            var amount = t.Amount.Currency == "USD" ? (t.Amount.AmountMinor / 100m).ToString(System.Globalization.CultureInfo.InvariantCulture) : t.Amount.AmountMinor.ToString();
            var note = $"\"{t.Note?.Replace("\"", "\"\"") ?? ""}\"";
            sb.AppendLine($"{date},{type},{cat},{amount},{t.Amount.Currency},{note}");
        }

        var bytes = System.Text.Encoding.UTF8.GetBytes(sb.ToString());
        var fileName = $"LuyKnhom_{month ?? DateTime.UtcNow.ToString("yyyy-MM")}.csv";
        return File(bytes, "text/csv", fileName);
    }

    [HttpGet("summary")]
    public async Task<ActionResult<MonthlySummaryDto>> Summary([FromQuery] string? month)
        => Ok(await _service.SummaryAsync(User.GetUserId(), month ?? ""));

    /// <summary>Geo-tagged transactions for the spending map. <c>months</c>=0 → all time.</summary>
    [HttpGet("locations")]
    public async Task<ActionResult<IReadOnlyList<TransactionDto>>> Locations([FromQuery] int months = 1)
        => Ok(await _service.GetLocationsAsync(User.GetUserId(), months));

    [HttpGet("cashflow")]
    public async Task<ActionResult<CashFlowProjectionDto>> CashFlow()
        => Ok(await _service.GetCashFlowProjectionAsync(User.GetUserId()));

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
    {
        try
        {
            return await _service.DeleteAsync(User.GetUserId(), id) ? NoContent() : NotFound();
        }
        catch (ArgumentException ex) { return BadRequest(new { error = ex.Message }); }
    }
}
