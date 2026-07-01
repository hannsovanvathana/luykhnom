/**
 * Renders the Bakong-style KHQR card to a PNG for sharing / saving that looks
 * 100% identical to the on-screen preview.
 *
 * WHY DOM capture (not hand-drawn canvas): an earlier version painted the card
 * manually on a <canvas>, but hand-matching the CSS layout (font sizes, padding,
 * grid gaps, badge position) always drifted from the real card. Here we instead
 * build a hidden replica of the exact same card markup + CSS at the SAME 270px
 * size the app renders it, then rasterize it with html2canvas at scale 4 → a
 * crisp ~1080px image that matches the preview pixel-for-pixel by construction.
 *
 * Khmer glyphs (the ៛ riel sign) are handled by splitting each label into
 * per-script <span>s with a single explicit font-family, so neither the DOM nor
 * html2canvas has to fall back through a font stack per-character.
 */

export interface KhqrCardData {
  merchantName: string;
  amountText: string;
  currencySymbol: string;
  /** Raw base64 PNG (no "data:image/png;base64," prefix). */
  qrPngBase64: string;
}

const KHMER_RANGE = /[ក-៿]/;

/** Build HTML that renders `text` with a single explicit font per Khmer/Latin run,
 * so the ៛ sign never falls back to Poppins (which has no Khmer glyphs). */
function perScriptHtml(text: string): string {
  const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  let html = '';
  let run = '';
  let runIsKhmer: boolean | null = null;
  const flush = () => {
    if (!run) return;
    const family = runIsKhmer ? "'MiSans Khmer', sans-serif" : "'Poppins', sans-serif";
    html += `<span style="font-family:${family}">${esc(run)}</span>`;
    run = '';
  };
  for (const ch of text) {
    const khmer = KHMER_RANGE.test(ch);
    if (runIsKhmer !== null && khmer !== runIsKhmer) flush();
    run += ch;
    runIsKhmer = khmer;
  }
  flush();
  return html;
}

function loadImg(src: string): Promise<void> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve();
    img.onerror = () => resolve();
    img.src = src;
  });
}

export async function renderKhqrCardBlob(data: KhqrCardData): Promise<Blob | null> {
  const badgeFontSize = data.currencySymbol === '$' ? 18 : 17;

  // Off-screen host — the card is built at the exact 270px size the app uses, so
  // its CSS renders identically; html2canvas scale:4 turns it into a crisp image.
  const host = document.createElement('div');
  host.style.cssText =
    'position:fixed;left:-99999px;top:0;width:270px;pointer-events:none;z-index:-1;';
  host.innerHTML = `
    <div class="lk-share-card" style="
      width:270px;aspect-ratio:20/29;display:grid;grid-template-rows:12.5% 1fr;
      overflow:hidden;border-radius:16px;background:#fff;
      box-shadow:0 22px 60px rgba(225,35,46,0.09),0 10px 26px rgba(0,0,0,0.07);
      font-family:'Poppins','MiSans Khmer',sans-serif;">
      <div style="position:relative;display:grid;place-items:center;background:#e1232e;">
        <img src="/assets/KHQR_Logo_White.png" style="width:min(30%,74px);height:auto;display:block;object-fit:contain;" />
      </div>
      <div style="min-height:0;display:grid;grid-template-rows:auto minmax(0,1fr);gap:9px;padding:6.5% 8.5% 8%;">
        <div style="display:grid;justify-items:start;gap:3px;padding-bottom:8px;border-bottom:1px dashed #b8b8b8;">
          <span style="max-width:100%;overflow:hidden;color:#1d1d1d;font-size:14px;font-weight:500;
            text-overflow:ellipsis;white-space:nowrap;">${perScriptHtml(data.merchantName)}</span>
          <strong style="font-size:22px;font-weight:700;line-height:1.05;color:#111;
            font-variant-numeric:tabular-nums;">${perScriptHtml(data.amountText)}</strong>
        </div>
        <div style="position:relative;min-height:0;display:grid;place-items:center;padding:2%;border-radius:14px;background:#fff;">
          <img src="data:image/png;base64,${data.qrPngBase64}"
            style="width:100%;height:auto;aspect-ratio:1/1;display:block;image-rendering:pixelated;" />
          <div style="position:absolute;inset:50% auto auto 50%;width:38px;height:38px;
            display:grid;place-items:center;transform:translate(-50%,-50%);border:4px solid #fff;
            border-radius:50%;background:#000;color:#fff;font-size:${badgeFontSize}px;font-weight:700;
            line-height:1;box-shadow:0 8px 18px rgba(0,0,0,0.18);">
            <span style="font-family:'MiSans Khmer','Poppins',sans-serif;">${data.currencySymbol}</span>
          </div>
        </div>
      </div>
    </div>`;
  document.body.appendChild(host);

  try {
    // Make sure the self-hosted fonts + the logo + the QR are all ready before capture,
    // otherwise the first paint can fall back to a system font / blank image.
    try {
      await Promise.all([
        document.fonts.load('500 14px "Poppins"', data.merchantName),
        document.fonts.load('700 22px "Poppins"', data.amountText),
        document.fonts.load('500 14px "MiSans Khmer"', data.merchantName + '៛'),
        document.fonts.load('700 22px "MiSans Khmer"', data.amountText + '៛'),
      ]);
      await document.fonts.ready;
    } catch { /* fall back to system fonts */ }
    await Promise.all([
      loadImg('/assets/KHQR_Logo_White.png'),
      loadImg(`data:image/png;base64,${data.qrPngBase64}`),
    ]);

    const html2canvas = (await import('html2canvas')).default;
    const cardEl = host.firstElementChild as HTMLElement;
    const canvas = await html2canvas(cardEl, {
      backgroundColor: null,   // transparent around the card's rounded corners
      scale: 4,                // 270px card → ~1080px crisp output
      useCORS: true,
      logging: false,
    });
    return await new Promise((resolve) => canvas.toBlob((b) => resolve(b), 'image/png'));
  } catch {
    return null;
  } finally {
    host.remove();
  }
}
