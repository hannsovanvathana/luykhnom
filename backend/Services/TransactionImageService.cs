using LuyKnhom.Api.Data;
using LuyKnhom.Api.Entities;
using Microsoft.EntityFrameworkCore;
using SixLabors.ImageSharp;
using SixLabors.ImageSharp.Formats.Jpeg;
using SixLabors.ImageSharp.Processing;

namespace LuyKnhom.Api.Services;

public interface ITransactionImageService
{
    /// <summary>Compresses and stores (or replaces) the receipt image for a transaction
    /// the user owns. Returns false when the transaction isn't theirs or the image is unusable.</summary>
    Task<bool> AttachAsync(long userId, long transactionId, byte[] imageBytes, CancellationToken ct = default);

    Task<(byte[] Data, string ContentType)?> GetAsync(long userId, long transactionId, CancellationToken ct = default);
}

public class TransactionImageService : ITransactionImageService
{
    /// <summary>Longest image side after compression — plenty for reading a receipt.</summary>
    private const int MaxDimension = 1280;
    private const int JpegQuality = 70;
    /// <summary>Reject absurd uploads before decoding (guards memory).</summary>
    private const int MaxInputBytes = 15 * 1024 * 1024;

    private readonly AppDbContext _db;
    private readonly ILogger<TransactionImageService> _log;

    public TransactionImageService(AppDbContext db, ILogger<TransactionImageService> log)
    {
        _db = db;
        _log = log;
    }

    public async Task<bool> AttachAsync(long userId, long transactionId, byte[] imageBytes, CancellationToken ct = default)
    {
        if (imageBytes.Length == 0 || imageBytes.Length > MaxInputBytes) return false;

        var owns = await _db.Transactions.AnyAsync(t => t.Id == transactionId && t.UserId == userId, ct);
        if (!owns) return false;

        byte[] compressed;
        try
        {
            compressed = await CompressAsync(imageBytes, ct);
        }
        catch (Exception ex)
        {
            _log.LogWarning(ex, "Receipt image compression failed for tx {TxId}", transactionId);
            return false;
        }

        var existing = await _db.TransactionImages.FirstOrDefaultAsync(i => i.TransactionId == transactionId, ct);
        if (existing is null)
        {
            _db.TransactionImages.Add(new TransactionImage
            {
                TransactionId = transactionId,
                Data = compressed,
                ContentType = "image/jpeg",
                SizeBytes = compressed.Length,
            });
        }
        else
        {
            existing.Data = compressed;
            existing.ContentType = "image/jpeg";
            existing.SizeBytes = compressed.Length;
            existing.CreatedAt = DateTime.UtcNow;
        }
        await _db.SaveChangesAsync(ct);
        return true;
    }

    public async Task<(byte[] Data, string ContentType)?> GetAsync(long userId, long transactionId, CancellationToken ct = default)
    {
        var img = await _db.TransactionImages.AsNoTracking()
            .Where(i => i.TransactionId == transactionId && i.Transaction.UserId == userId)
            .Select(i => new { i.Data, i.ContentType })
            .FirstOrDefaultAsync(ct);
        return img is null ? null : (img.Data, img.ContentType);
    }

    /// <summary>Downscale to <see cref="MaxDimension"/> and re-encode as JPEG. Strips
    /// EXIF-heavy originals down to ~50–150KB, and normalizes whatever format came in.</summary>
    private static async Task<byte[]> CompressAsync(byte[] input, CancellationToken ct)
    {
        using var image = SixLabors.ImageSharp.Image.Load(input);
        if (image.Width > MaxDimension || image.Height > MaxDimension)
        {
            image.Mutate(x => x.Resize(new ResizeOptions
            {
                Mode = ResizeMode.Max,
                Size = new Size(MaxDimension, MaxDimension),
            }));
        }
        using var ms = new MemoryStream();
        await image.SaveAsJpegAsync(ms, new JpegEncoder { Quality = JpegQuality }, ct);
        return ms.ToArray();
    }
}
