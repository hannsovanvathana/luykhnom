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
    /// <summary>Fetch one of a product's photos by slot index (0 = primary, 1, 2).</summary>
    Task<(byte[] Data, string ContentType)?> GetImageAsync(long userId, long id, int index = 0, CancellationToken ct = default);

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
                p.Category != null ? p.Category.NameKh : null, p.ImageData != null, p.CreatedAt,
                (p.ImageData != null ? 1 : 0) + (p.ImageData2 != null ? 1 : 0) + (p.ImageData3 != null ? 1 : 0)))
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

    public async Task<(byte[] Data, string ContentType)?> GetImageAsync(long userId, long id, int index = 0, CancellationToken ct = default)
    {
        var p = await _db.Products.AsNoTracking()
            .Where(p => p.Id == id && p.UserId == userId)
            .Select(p => new
            {
                p.ImageData, p.ImageContentType,
                p.ImageData2, p.ImageContentType2,
                p.ImageData3, p.ImageContentType3,
            })
            .FirstOrDefaultAsync(ct);
        if (p is null) return null;

        var (data, type) = index switch
        {
            0 => (p.ImageData, p.ImageContentType),
            1 => (p.ImageData2, p.ImageContentType2),
            2 => (p.ImageData3, p.ImageContentType3),
            _ => (null, null),
        };
        return data is null ? null : (data, type ?? "image/jpeg");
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
        if (dto.Name.Trim().Length > 100) throw new ArgumentException("Name cannot exceed 100 characters");
        if (dto.PriceMinor <= 0) throw new ArgumentException("PriceMinor must be positive");
        var currency = CurrencyRules.Normalize(dto.Currency);
        if (!CurrencyRules.IsSupported(currency)) throw new ArgumentException($"Unsupported currency '{dto.Currency}'");

        if (dto.CategoryId is { } catId)
        {
            var owns = await _db.Categories.AnyAsync(c => c.Id == catId
                && (c.UserId == null || c.UserId == userId)
                && c.Type == TransactionType.Expense, ct);
            if (!owns) throw new ArgumentException("Invalid category");
        }

        entity.Name = dto.Name.Trim();
        entity.PriceMinor = dto.PriceMinor;
        entity.Currency = currency;
        entity.CategoryId = dto.CategoryId;

        if (dto.Base64Images is not null)
        {
            // Replace-all: the client sends the full desired set (0–3 photos). Compress
            // each, pack contiguously into slots 1–3, and clear any remaining slots.
            var packed = new List<byte[]>();
            foreach (var b64 in dto.Base64Images.Take(3))
            {
                if (string.IsNullOrWhiteSpace(b64)) continue;
                packed.Add(await CompressBase64Async(b64, ct));
            }
            entity.ImageData = packed.Count > 0 ? packed[0] : null;
            entity.ImageContentType = packed.Count > 0 ? "image/jpeg" : null;
            entity.ImageData2 = packed.Count > 1 ? packed[1] : null;
            entity.ImageContentType2 = packed.Count > 1 ? "image/jpeg" : null;
            entity.ImageData3 = packed.Count > 2 ? packed[2] : null;
            entity.ImageContentType3 = packed.Count > 2 ? "image/jpeg" : null;
        }
        else if (!string.IsNullOrWhiteSpace(dto.Base64Image))
        {
            // Legacy single-image path (bot / older clients): set the primary slot only.
            entity.ImageData = await CompressBase64Async(dto.Base64Image, ct);
            entity.ImageContentType = "image/jpeg";
        }
    }

    /// <summary>Decode + validate + compress a base64 image to the stored JPEG policy.</summary>
    private async Task<byte[]> CompressBase64Async(string base64, CancellationToken ct)
    {
        byte[] raw;
        try { raw = Convert.FromBase64String(base64); }
        catch (FormatException) { throw new ArgumentException("Invalid base64 image"); }
        if (raw.Length == 0 || raw.Length > ImageCompressor.MaxInputBytes)
            throw new ArgumentException("Image too large");
        try { return await ImageCompressor.CompressAsync(raw, ct); }
        catch (Exception ex)
        {
            _log.LogWarning(ex, "Product image compression failed");
            throw new ArgumentException("Unusable image");
        }
    }

    private async Task<string?> CategoryNameAsync(long? categoryId, CancellationToken ct)
        => categoryId is null ? null
           : await _db.Categories.Where(c => c.Id == categoryId).Select(c => c.NameKh).FirstOrDefaultAsync(ct);

    private static ProductDto ToDto(Product p, string? categoryNameKh)
        => new(p.Id, p.Name, p.PriceMinor, p.Currency, p.CategoryId, categoryNameKh, p.ImageData != null, p.CreatedAt,
            (p.ImageData != null ? 1 : 0) + (p.ImageData2 != null ? 1 : 0) + (p.ImageData3 != null ? 1 : 0));
}
