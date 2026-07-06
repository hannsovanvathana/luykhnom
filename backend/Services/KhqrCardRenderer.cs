using SixLabors.Fonts;
using SixLabors.ImageSharp;
using SixLabors.ImageSharp.Drawing;
using SixLabors.ImageSharp.Drawing.Processing;
using SixLabors.ImageSharp.PixelFormats;
using SixLabors.ImageSharp.Processing;

namespace LuyKnhom.Api.Services;

/// <summary>
/// Draws the branded Bakong-style KHQR "card" (red KHQR header, merchant name,
/// amount, dashed divider, QR, black currency badge) server-side, so the Telegram
/// bot can send the same styled image the mini app produces — the app renders its
/// card in-browser with html2canvas, which the bot obviously can't do.
///
/// Registered as a singleton: the fonts + logo are loaded once and reused.
/// </summary>
public interface IKhqrCardRenderer
{
    /// <param name="qrPng">The bare QR PNG (as produced by QRCoder).</param>
    byte[] Render(string merchantName, string amountText, string currencySymbol, byte[] qrPng);
}

public class KhqrCardRenderer : IKhqrCardRenderer
{
    // Same 20:29 proportions as the mini-app card, at print-ish resolution.
    private const int W = 1000;
    private const int H = 1450;

    private static readonly Color Red = Color.ParseHex("e1232e");
    private static readonly Color NameColor = Color.ParseHex("1d1d1d");
    private static readonly Color AmountColor = Color.ParseHex("111111");
    private static readonly Color DashColor = Color.ParseHex("b8b8b8");

    private readonly FontFamily _latinMedium;
    private readonly FontFamily _latinBold;
    private readonly FontFamily _khmerMedium;
    private readonly FontFamily _khmerBold;
    private readonly Image<Rgba32> _logo;

    public KhqrCardRenderer()
    {
        var assets = System.IO.Path.Combine(AppContext.BaseDirectory, "Assets");
        var fonts = System.IO.Path.Combine(assets, "fonts");
        var collection = new FontCollection();
        // PoppinsApp-*/MiSansKhmer-* are converted from the mini app's own woff2 files,
        // so the card's glyphs (incl. the ៛ riel sign, which MiSans draws very
        // differently from Noto) are identical to what the app template shows.
        _latinMedium = collection.Add(System.IO.Path.Combine(fonts, "PoppinsApp-500.ttf"));
        // The app self-hosts Poppins only up to 600, so its "700" amount actually
        // renders with the SemiBold face — real Bold(700) looked visibly too heavy.
        _latinBold = collection.Add(System.IO.Path.Combine(fonts, "PoppinsApp-600.ttf"));
        _khmerMedium = collection.Add(System.IO.Path.Combine(fonts, "MiSansKhmer-500.ttf"));
        _khmerBold = collection.Add(System.IO.Path.Combine(fonts, "MiSansKhmer-600.ttf"));
        _logo = Image.Load<Rgba32>(System.IO.Path.Combine(assets, "KHQR_Logo_White.png"));
    }

    public byte[] Render(string merchantName, string amountText, string currencySymbol, byte[] qrPng)
    {
        var headerH = (int)(H * 0.125);
        var padX = (int)(W * 0.085);
        var contentW = W - padX * 2;
        // Khmer glyphs (the ៛ riel sign, Khmer names) fall back to MiSans Khmer when
        // the Latin font lacks them — same cascade as the app's CSS font stack.
        var khmerFallback = new[] { _khmerBold };

        using var img = new Image<Rgba32>(W, H);   // transparent outside the rounded card
        using var qr = Image.Load<Rgba32>(qrPng);
        var card = RoundedRect(0, 0, W, H, 40f);

        img.Mutate(ctx =>
        {
            // White rounded card body, then the red header clipped to the same rounded
            // path so its top corners follow the card's rounding (matches the mini app).
            ctx.Fill(Color.White, card);
            ctx.Clip(card, c => c.Fill(Red, new RectangularPolygon(0, 0, W, headerH)));

            // KHQR wordmark centered in the header.
            var logoW = (int)(W * 0.27);
            var logoH = (int)((double)_logo.Height / _logo.Width * logoW);
            using var logo = _logo.Clone(x => x.Resize(logoW, logoH));
            ctx.DrawImage(logo, new Point((W - logoW) / 2, (headerH - logoH) / 2), 1f);

            // Merchant name. Pick the primary font by script (Khmer names shape better
            // with the Khmer font primary), and guard the draw: SixLabors' shaper NREs on
            // a few rare Khmer double-coeng clusters — if that happens, skip the name
            // rather than crash the whole card (the amount, QR and bot caption carry it).
            // App card: body top padding is 6.5% of the card WIDTH (CSS % padding).
            var y = headerH + W * 0.065f;
            var nameHasKhmer = merchantName.Any(c => c is >= 'ក' and <= '៿');
            var namePrimary = nameHasKhmer ? _khmerMedium : _latinMedium;
            var nameFallback = nameHasKhmer ? new[] { _latinMedium } : new[] { _khmerMedium };
            try
            {
                ctx.DrawText(
                    new RichTextOptions(namePrimary.CreateFont(50, FontStyle.Regular))
                    {
                        Origin = new PointF(padX, y),
                        FallbackFontFamilies = nameFallback,
                        VerticalAlignment = VerticalAlignment.Top,
                        WrappingLength = contentW,
                    },
                    merchantName, NameColor);
            }
            catch (NullReferenceException) { /* unshapeable name — omit it */ }
            y += 74;

            // Amount — Poppins Bold (the app card uses font-weight 700).
            ctx.DrawText(
                new RichTextOptions(_latinBold.CreateFont(84, FontStyle.Regular))
                {
                    Origin = new PointF(padX, y),
                    FallbackFontFamilies = khmerFallback,
                    VerticalAlignment = VerticalAlignment.Top,
                },
                amountText, AmountColor);
            y += 124;

            // Dashed divider (drawn as short segments — reliable across pen APIs).
            const float dashLen = 12f, gap = 9f;
            for (float dx = padX; dx < W - padX; dx += dashLen + gap)
                ctx.DrawLine(DashColor, 3f, new PointF(dx, y), new PointF(Math.Min(dx + dashLen, W - padX), y));
            y += H * 0.05f;

            // QR — nearest-neighbour resize keeps the modules crisp at any size.
            var qrSize = contentW;
            using var qrScaled = qr.Clone(x => x.Resize(new ResizeOptions
            {
                Size = new Size(qrSize, qrSize),
                Sampler = KnownResamplers.NearestNeighbor,
            }));
            var qrY = (int)y;
            ctx.DrawImage(qrScaled, new Point(padX, qrY), 1f);

            // Centre currency badge.
            var cx = padX + qrSize / 2f;
            var cy = qrY + qrSize / 2f;
            // App badge at 270px: 38px circle, 4px white ring, 17-18px symbol → scaled
            // to this 1000px render: ring ≈ 15px, symbol ≈ 0.92 × radius.
            var badgeR = qrSize * 0.085f;
            ctx.Fill(Color.White, new EllipsePolygon(cx, cy, badgeR + 15));
            ctx.Fill(Color.Black, new EllipsePolygon(cx, cy, badgeR));
            ctx.DrawText(
                new RichTextOptions(_khmerBold.CreateFont(badgeR * 0.92f, FontStyle.Regular))
                {
                    Origin = new PointF(cx, cy),
                    FallbackFontFamilies = new[] { _latinBold },
                    HorizontalAlignment = HorizontalAlignment.Center,
                    VerticalAlignment = VerticalAlignment.Center,
                },
                currencySymbol, Color.White);
        });

        using var outMs = new MemoryStream();
        img.SaveAsPng(outMs);
        return outMs.ToArray();
    }

    /// <summary>Rounded-rectangle path (4 corner arcs auto-joined by straight edges).</summary>
    private static IPath RoundedRect(float x, float y, float w, float h, float r)
    {
        var pb = new PathBuilder();
        pb.AddArc(new PointF(x + r, y + r), r, r, 0, 180, 90);          // top-left
        pb.AddArc(new PointF(x + w - r, y + r), r, r, 0, 270, 90);      // top-right
        pb.AddArc(new PointF(x + w - r, y + h - r), r, r, 0, 0, 90);    // bottom-right
        pb.AddArc(new PointF(x + r, y + h - r), r, r, 0, 90, 90);       // bottom-left
        pb.CloseAllFigures();
        return pb.Build();
    }
}
