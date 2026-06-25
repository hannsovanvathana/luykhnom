# Fonts (self-hosted woff2)

Drop these files here. They are referenced by `@font-face` in `src/styles.scss`
and preloaded in `src/index.html`. Served at `/assets/fonts/...`.

Required files:

- `Poppins-Regular.woff2`   (weight 400)
- `Poppins-Medium.woff2`    (weight 500)
- `Poppins-SemiBold.woff2`  (weight 600)
- `MiSansKhmer-VF.woff2`    (MiSans Khmer variable font, weights 100–700)

Sources:
- Poppins — Google Fonts (download TTF, convert to woff2).
- MiSans Khmer — Xiaomi MiSans (convert the variable font to woff2).

Convert with e.g. `woff2_compress` or fonttools:
`fonttools ttLib.woff2 compress Poppins-Regular.ttf`

> Offline-first: never load fonts from a CDN at runtime. Keep them here.
