using LuyKnhom.Api.Data;
using LuyKnhom.Api.Dtos;
using LuyKnhom.Api.Entities;
using Microsoft.EntityFrameworkCore;

namespace LuyKnhom.Api.Services;

public interface IProductService
{
    Task<IReadOnlyList<ProductDto>> ListAsync(long userId, CancellationToken ct = default);
    Task<ProductDto> CreateAsync(long userId, SaveProductDto dto, CancellationToken ct = default);
    Task<ProductDto?> UpdateAsync(long userId, long id, SaveProductDto dto, CancellationToken ct = default);
    Task<bool> DeleteAsync(long userId, long id, CancellationToken ct = default);
    Task<(byte[] Data, string ContentType)?> GetImageAsync(long userId, long id, CancellationToken ct = default);

    /// <summary>One-tap expense from a saved product (its price/currency/category),
    /// or null when the product isn't the user's.</summary>
    Task<TransactionDto?> LogAsync(long userId, long id, CancellationToken ct = default);
}

public class ProductService : IProductService
{
    private readonly AppDbContext _db;
    private readonly ITransactionService _transactions;
    private readonly ILogger<ProductService> _log;

    public ProductService(AppDbContext db, ITransactionService transactions, ILogger<ProductService> log)
    {
        _db = db;
        _transactions = transactions;
        _log = log;
    }

    public async Task<IReadOnlyList<ProductDto>> ListAsync(long userId, CancellationToken ct = default)
        => await _db.Products.AsNoTracking()
            .Where(p => p.UserId == userId)
            .OrderBy(p => p.Name)
            .Select(p => new ProductDto(p.Id, p.Name, p.PriceMinor, p.Currency, p.CategoryId,
                p.Category != null ? p.Category.NameKh : null, p.ImageData != null, p.CreatedAt))
            .ToListAsync(ct);

    public async Task<ProductDto> CreateAsync(long userId, SaveProductDto dto, CancellationToken ct = default)
    {
        var entity = new Product { UserId = userId };
        await ApplyAsync(userId, entity, dto, ct);
        _db.Products.Add(entity);
        await _db.SaveChangesAsync(ct);
        return ToDto(entity, await CategoryNameAsync(entity.CategoryId, ct));
    }

    public async Task<ProductDto?> UpdateAsync(long userId, long id, SaveProductDto dto, CancellationToken ct = default)
    {
        var entity = await _db.Products.FirstOrDefaultAsync(p => p.Id == id && p.UserId == userId, ct);
        if (entity is null) return null;
        await ApplyAsync(userId, entity, dto, ct);
        entity.UpdatedAt = DateTime.UtcNow;
        await _db.SaveChangesAsync(ct);
        return ToDto(entity, await CategoryNameAsync(entity.CategoryId, ct));
    }

    public async Task<bool> DeleteAsync(long userId, long id, CancellationToken ct = default)
    {
        var entity = await _db.Products.FirstOrDefaultAsync(p => p.Id == id && p.UserId == userId, ct);
        if (entity is null) return false;
        _db.Products.Remove(entity);
        await _db.SaveChangesAsync(ct);
        return true;
    }

    public async Task<(byte[] Data, string ContentType)?> GetImageAsync(long userId, long id, CancellationToken ct = default)
    {
        var img = await _db.Products.AsNoTracking()
            .Where(p => p.Id == id && p.UserId == userId && p.ImageData != null)
            .Select(p => new { p.ImageData, p.ImageContentType })
            .FirstOrDefaultAsync(ct);
        return img is null ? null : (img.ImageData!, img.ImageContentType ?? "image/jpeg");
    }

    public async Task<TransactionDto?> LogAsync(long userId, long id, CancellationToken ct = default)
    {
        var product = await _db.Products.AsNoTracking().FirstOrDefaultAsync(p => p.Id == id && p.UserId == userId, ct);
        if (product is null) return null;

        // USD needs a rate snapshot — use the user's configured rate.
        decimal? rate = null;
        if (product.Currency == "USD")
            rate = await _db.Users.Where(u => u.Id == userId).Select(u => u.UsdToKhrRate).FirstAsync(ct);

        return await _transactions.CreateAsync(userId, new CreateTransactionDto(
            TransactionType.Expense, product.PriceMinor, product.Currency,
            product.CategoryId, product.Name, DateTime.UtcNow, rate));
    }

    /// <summary>Validation + field mapping shared by create/update. Null Base64Image keeps the photo.</summary>
    private async Task ApplyAsync(long userId, Product entity, SaveProductDto dto, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(dto.Name)) throw new ArgumentException("Name is required");
        if (dto.PriceMinor <= 0) throw new ArgumentException("PriceMinor must be positive");
        var currency = CurrencyRules.Normalize(dto.Currency);
        if (!CurrencyRules.IsSupported(currency)) throw new ArgumentException($"Unsupported currency '{dto.Currency}'");

        if (dto.CategoryId is { } catId)
        {
            var owns = await _db.Categories.AnyAsync(c => c.Id == catId && (c.UserId == null || c.UserId == userId), ct);
            if (!owns) throw new ArgumentException("Invalid category");
        }

        entity.Name = dto.Name.Trim();
        entity.PriceMinor = dto.PriceMinor;
        entity.Currency = currency;
        entity.CategoryId = dto.CategoryId;

        if (!string.IsNullOrWhiteSpace(dto.Base64Image))
        {
            byte[] raw;
            try { raw = Convert.FromBase64String(dto.Base64Image); }
            catch (FormatException) { throw new ArgumentException("Invalid base64 image"); }
            if (raw.Length == 0 || raw.Length > ImageCompressor.MaxInputBytes)
                throw new ArgumentException("Image too large");
            try
            {
                entity.ImageData = await ImageCompressor.CompressAsync(raw, ct);
                entity.ImageContentType = "image/jpeg";
            }
            catch (Exception ex)
            {
                _log.LogWarning(ex, "Product image compression failed");
                throw new ArgumentException("Unusable image");
            }
        }
    }

    private async Task<string?> CategoryNameAsync(long? categoryId, CancellationToken ct)
        => categoryId is null ? null
           : await _db.Categories.Where(c => c.Id == categoryId).Select(c => c.NameKh).FirstOrDefaultAsync(ct);

    private static ProductDto ToDto(Product p, string? categoryNameKh)
        => new(p.Id, p.Name, p.PriceMinor, p.Currency, p.CategoryId, categoryNameKh, p.ImageData != null, p.CreatedAt);
}
