using SixLabors.ImageSharp;
using SixLabors.ImageSharp.Formats.Jpeg;
using SixLabors.ImageSharp.Processing;

namespace LuyKnhom.Api.Services;

/// <summary>
/// One compression policy for every stored photo (receipts, products):
/// downscale to max 1280px and re-encode as JPEG q70 (~50–150KB), normalizing
/// whatever format came in and stripping EXIF weight.
/// </summary>
public static class ImageCompressor
{
    public const int MaxDimension = 1280;
    public const int JpegQuality = 70;
    /// <summary>Reject absurd uploads before decoding (guards memory).</summary>
    public const int MaxInputBytes = 15 * 1024 * 1024;

    public static async Task<byte[]> CompressAsync(byte[] input, CancellationToken ct)
    {
        using var image = SixLabors.ImageSharp.Image.Load(input);
        image.Mutate(x => x.AutoOrient());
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
