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

export async function renderKhqrCardBlob(data: KhqrCardData): Promise<Blob | null> {
  const canvas = document.createElement('canvas');
  canvas.width = CARD_W;
  canvas.height = CARD_H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  // Load fonts + the KHQR logo + the QR image in parallel before drawing anything.
  const fontsReady = (async () => {
    try {
      await Promise.all([
        document.fonts.load('500 32px "Poppins"'),
        document.fonts.load('700 64px "Poppins"'),
        document.fonts.load('500 32px "MiSans Khmer"'),
        document.fonts.load('700 64px "MiSans Khmer"'),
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
  ctx.font = '500 30px "Poppins", "MiSans Khmer", sans-serif';
  ctx.textBaseline = 'top';
  ctx.fillText(data.merchantName, padX, y, CARD_W - padX * 2);
  y += 46;

  // Amount.
  ctx.fillStyle = '#111111';
  ctx.font = '700 68px "Poppins", "MiSans Khmer", sans-serif';
  ctx.fillText(data.amountText, padX, y, CARD_W - padX * 2);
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
  const qrSize = CARD_W - padX * 2;
  const qrX = padX;
  const qrY = y;
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(qrImg, qrX, qrY, qrSize, qrSize);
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
  ctx.font = `700 ${Math.round(badgeR * 1.15)}px "Poppins", sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(data.currencySymbol, cx, cy + 2);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';

  return new Promise((resolve) => canvas.toBlob((b) => resolve(b), 'image/png', 1));
}
