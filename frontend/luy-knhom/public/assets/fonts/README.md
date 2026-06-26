# Fonts (self-hosted woff2)

These files are referenced by `@font-face` in `src/styles.scss` and preloaded in
`src/index.html`. Served at `/assets/fonts/...`. **Names must match exactly.**

Installed:

- `poppins-400.woff2` / `poppins-500.woff2` / `poppins-600.woff2`
  — Poppins (Latin), `latin` subset, from Google Fonts (OFL, free to self-host).
- `misans-khmer-400.woff2` / `misans-khmer-500.woff2` / `misans-khmer-600.woff2`
  — MiSans Khmer (Regular/Medium/Demibold), web subset from the `dsrkafuu/misans`
    mirror of Xiaomi MiSans (free for web use).

Weights map to the design system: 400 body, 500 labels/amounts, 600 headings/balance.

> Offline-first: never load fonts from a CDN at runtime. Keep them here.
> If a file is missing or misnamed, the browser falls back to a system font — the
> in-app `.font-debug` strip on the home screen helps you spot this.
