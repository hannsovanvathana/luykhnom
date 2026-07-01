/**
 * Draws the Bakong-style KHQR card natively on a high-resolution <canvas>, instead
 * of screenshotting the on-screen DOM card (html2canvas re-rasterizes whatever's
 * already been downscaled for display — e.g. a QR shown at ~180 CSS px — producing
 * a blurry shared image even though the source QR PNG from the backend is high-res).
 *
 * Drawing from scratch lets us: (1) paint the QR with image smoothing OFF so its
 * modules stay crisp at any output size, and (2) pick the output resolution
 * ourselves (1000x1450) regardless of how small the card renders on screen.
 */

export interface KhqrCardData {
  merchantName: string;
  amountText: string;
  currencySymbol: string;
  /** Raw base64 PNG (no "data:image/png;base64," prefix). */
  qrPngBase64: string;
}

const CARD_W = 1000;
const CARD_H = 1450;
const HEADER_H = Math.round(CARD_H * 0.125);
const RED = '#e1232e';

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`failed to load image: ${src.slice(0, 40)}`));
    img.src = src;
  });
}

function roundRectPath(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

// Canvas's fillText does NOT reliably fall back per-character through a font stack
// the way CSS/DOM text does — some browsers only ever use the first font in the
// list, so a Khmer glyph (e.g. the ៛ riel sign) inside mostly-Latin text renders
// as a broken/wrong-looking shape instead of falling back to MiSans Khmer. Split
// the text into Latin/Khmer runs and set the font explicitly per run instead.
const KHMER_RANGE = /[ក-៿]/;

function isKhmerChar(ch: string): boolean {
  return KHMER_RANGE.test(ch);
}

/** Draws `text` left-to-right starting at (x, y), switching font per Khmer/Latin run. */
function fillMixedScriptText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  weight: number,
  size: number,
): void {
  let cursor = x;
  let run = '';
  let runIsKhmer: boolean | null = null;

  const flush = () => {
    if (!run) return;
    ctx.font = `${weight} ${size}px "${runIsKhmer ? 'MiSans Khmer' : 'Poppins'}", sans-serif`;
    ctx.fillText(run, cursor, y);
    cursor += ctx.measureText(run).width;
    run = '';
  };

  for (const ch of text) {
    const khmer = isKhmerChar(ch);
    if (runIsKhmer !== null && khmer !== runIsKhmer) flush();
    run += ch;
    runIsKhmer = khmer;
  }
  flush();
}

export async function renderKhqrCardBlob(data: KhqrCardData): Promise<Blob | null> {
  const canvas = document.createElement('canvas');
  canvas.width = CARD_W;
  canvas.height = CARD_H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  // Load fonts + the KHQR logo + the QR image in parallel before drawing anything.
  // Pass the ACTUAL text (name, amount, and both currency signs) to fonts.load so the
  // exact glyphs we're about to paint — especially the Khmer riel sign ៛ (U+17DB) —
  // are guaranteed resolved before drawing; otherwise the first paint can fall back to
  // a system font and the shared image shows a wrong-looking sign.
  const latinText = `${data.merchantName}${data.amountText}$`;
  const khmerText = `${data.merchantName}${data.amountText}៛`;
  const fontsReady = (async () => {
    try {
      await Promise.all([
        document.fonts.load('500 40px "Poppins"', latinText),
        document.fonts.load('700 68px "Poppins"', latinText),
        document.fonts.load('500 40px "MiSans Khmer"', khmerText),
        document.fonts.load('700 68px "MiSans Khmer"', khmerText),
      ]);
      await document.fonts.ready;
    } catch { /* fall back to default sans-serif if self-hosted fonts aren't ready */ }
  })();
  const [logo, qrImg] = await Promise.all([
    loadImage('/assets/KHQR_Logo_White.png'),
    loadImage(`data:image/png;base64,${data.qrPngBase64}`),
    fontsReady,
  ]);

  // Card background (rounded white rect + soft drop shadow).
  ctx.save();
  ctx.shadowColor = 'rgba(225,35,46,0.12)';
  ctx.shadowBlur = 40;
  ctx.shadowOffsetY = 20;
  roundRectPath(ctx, 0, 0, CARD_W, CARD_H, 32);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.restore();

  // Red header band (clipped to the card's rounded top corners).
  ctx.save();
  roundRectPath(ctx, 0, 0, CARD_W, CARD_H, 32);
  ctx.clip();
  ctx.fillStyle = RED;
  ctx.fillRect(0, 0, CARD_W, HEADER_H);
  ctx.restore();

  // KHQR wordmark, centered in the header.
  const logoH = HEADER_H * 0.46;
  const logoW = logo.width * (logoH / logo.height);
  ctx.drawImage(logo, (CARD_W - logoW) / 2, (HEADER_H - logoH) / 2, logoW, logoH);

  const padX = CARD_W * 0.085;
  let y = HEADER_H + CARD_H * 0.065;

  // Merchant name.
  ctx.fillStyle = '#1d1d1d';
  ctx.textBaseline = 'top';
  fillMixedScriptText(ctx, data.merchantName, padX, y, 500, 40);
  y += 56;

  // Amount.
  ctx.fillStyle = '#111111';
  fillMixedScriptText(ctx, data.amountText, padX, y, 700, 68);
  y += 100;

  // Dashed divider.
  ctx.strokeStyle = '#b8b8b8';
  ctx.lineWidth = 3;
  ctx.setLineDash([12, 9]);
  ctx.beginPath();
  ctx.moveTo(padX, y);
  ctx.lineTo(CARD_W - padX, y);
  ctx.stroke();
  ctx.setLineDash([]);
  y += CARD_H * 0.045;

  // QR — drawn with smoothing OFF so the modules stay sharp at any output size.
  // Guard against a non-square source PNG: stretching a rectangular image into a
  // square destination would shift the QR pattern's visual center away from the
  // badge's mathematical center, so crop to a centered square first if needed.
  const qrSize = CARD_W - padX * 2;
  const qrX = padX;
  const qrY = y;
  const srcSize = Math.min(qrImg.naturalWidth || qrImg.width, qrImg.naturalHeight || qrImg.height);
  const srcX = ((qrImg.naturalWidth || qrImg.width) - srcSize) / 2;
  const srcY = ((qrImg.naturalHeight || qrImg.height) - srcSize) / 2;
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(qrImg, srcX, srcY, srcSize, srcSize, qrX, qrY, qrSize, qrSize);
  ctx.imageSmoothingEnabled = true;

  // Center currency badge.
  const cx = qrX + qrSize / 2;
  const cy = qrY + qrSize / 2;
  const badgeR = qrSize * 0.085;
  ctx.beginPath();
  ctx.arc(cx, cy, badgeR + 7, 0, Math.PI * 2);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.beginPath();
  ctx.arc(cx, cy, badgeR, 0, Math.PI * 2);
  ctx.fillStyle = '#000000';
  ctx.shadowColor = 'rgba(0,0,0,0.25)';
  ctx.shadowBlur = 18;
  ctx.fill();
  ctx.shadowColor = 'transparent';
  ctx.fillStyle = '#ffffff';
  const badgeFont = isKhmerChar(data.currencySymbol) ? 'MiSans Khmer' : 'Poppins';
  ctx.font = `700 ${Math.round(badgeR * 1.15)}px "${badgeFont}", sans-serif`;
  ctx.textAlign = 'center';
  // Center on the glyph's real ink box, not the font's em box: the riel sign ៛ and the
  // dollar sign $ have very different ascent/descent, so a fixed baseline nudge leaves
  // one of them looking off-center. Measuring the actual bounding box centers either
  // sign exactly inside the circle.
  ctx.textBaseline = 'alphabetic';
  const gm = ctx.measureText(data.currencySymbol);
  const ascent = gm.actualBoundingBoxAscent || badgeR * 0.7;
  const descent = gm.actualBoundingBoxDescent || 0;
  const baselineY = cy + (ascent - descent) / 2;
  ctx.fillText(data.currencySymbol, cx, baselineY);
  ctx.textAlign = 'left';

  return new Promise((resolve) => canvas.toBlob((b) => resolve(b), 'image/png', 1));
}
