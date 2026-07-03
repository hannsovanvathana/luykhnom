# CLAUDE.md — លុយខ្ញុំ (My Money)

> Project rules and context. Claude Code reads this automatically. Keep it accurate; update when decisions change.

## What this is
A Khmer-first personal finance app for the Cambodian market: income/expense tracking, debt management (money owed / to collect), and Bakong KHQR payment collection. Delivered as a Telegram Mini App + Bot, sharing one backend with a PWA.

## Stack (locked)
- **Frontend:** Angular (standalone, latest LTS) — serves both the Telegram Mini App and the PWA from one codebase.
- **Backend:** ASP.NET Core Web API (C#, .NET 8+ LTS).
- **Database:** SQL Server + EF Core. *(Fallback: PostgreSQL — change provider only, keep code.)*
- **Bot:** C# `Telegram.Bot`.
- **Payments:** Bakong KHQR via `Kh.Gov.Nbc.BakongKHQR` + `QRCoder`.
- **Jobs:** Hangfire (job store in SQL Server).
- **Files:** Cloudflare R2 (S3-compatible, `AWSSDK.S3`).

## Hard rules — never violate
1. **Money is stored as integers.** Use `BIGINT` minor units (KHR = whole riel; USD = cents). Never `float`/`double`/`money` for amounts. Exchange rate = `DECIMAL(18,6)`. Currency = `CHAR(3)` (`KHR`/`USD`). Store an exchange-rate snapshot on every transaction.
2. **Khmer is the default UI language.** English is secondary.
3. **Fonts:** MiSans Khmer (self-hosted woff2) for Khmer, Poppins (self-hosted woff2) for Latin. Font stack = `'Poppins', 'MiSans Khmer', sans-serif` (Poppins first → Latin uses Poppins, Khmer auto-falls through to MiSans). `line-height` ≥ 1.7 everywhere Khmer text appears.
4. **One User links all auth identities.** Telegram now; email/password + Google OAuth later all resolve to the same `User`.
5. **Telegram initData validation:** the HMAC `hash` is computed over ALL fields except `hash` itself — this **includes** `signature`. (Verified empirically against the live Telegram client: excluding `signature` causes a `hash mismatch`. The `signature` field is only excluded for the *separate* Ed25519 third-party validation, not the HMAC `hash` check.) Verify `auth_date` freshness. Use constant-time comparison.
6. **Bakong payment polling only works from a Cambodia-hosted server.** Design KHQR generation + share for MVP; treat auto-payment-confirmation as a separate, KH-hosted concern. Do not block MVP on it.
7. **Offline-first PWA:** self-host fonts and assets; configure the service worker. Never depend on a CDN at runtime for fonts.

## UI principles (Apple-clean)
- Neutral surfaces + ONE accent color. No rainbow categories.
- Whitespace over borders. Separators = 0.5px hairlines, not heavy boxes. No gradients, no heavy shadows.
- Hierarchy via size + weight. Max 3 font weights (400 / 500 / 600).
- Money: `font-variant-numeric: tabular-nums`, right-aligned. Income = success color, expense = danger color (muted, not neon).
- One screen = one goal. If an element doesn't help the user finish the task, remove it.
- Dark mode: bind background/text to Telegram theme variables (`--tg-theme-bg-color`, `--tg-theme-text-color`, …) so it follows the user's Telegram theme.

## Architecture
`Angular (Mini App + PWA)` → `ASP.NET Core Web API` → `SQL Server`. `Telegram Bot (C#)` shares the same API/DB. Files in R2. Bakong called from backend.

## Data model (see ERD)
Core tables: `Users`, `Categories`, `Transactions`, `Persons`, `Debts`, `DebtPayments`, `KhqrInvoices`, `Products` (teach-once product: compressed photo + fixed price + category; one-tap or photo-recognition logging). `ProductPrices` (price history) still later.

## Conventions
- Backend folders: `Entities/`, `Data/` (`AppDbContext`), `Auth/`, `Controllers/`, `Services/`, `Dtos/`.
- Controllers stay thin; logic lives in `Services/`. Return DTOs, never EF entities, from controllers.
- Every EF schema change = a new migration. Never edit an applied migration.
- All amounts cross the API as `{ amountMinor: number, currency: "KHR"|"USD" }` — never as decimals.
- Protected endpoints use `[Authorize]`. The Angular interceptor attaches the JWT only to our own API base URL.

## Do NOT build (protect focus)
Crypto/web3, social feed, AI chatbot gimmicks, in-app chat (Telegram is the chat), stock/investment, languages beyond Khmer + English at launch.

## Commands
- Backend (in `/backend`): `dotnet build`, `dotnet run` (dev URL `http://localhost:5025` — the canonical port is whatever `Properties/launchSettings.json` `http` profile says; `frontend/luy-knhom/proxy.conf.json` `target` MUST match it), `dotnet ef migrations add <Name>`, `dotnet ef database update`. Set `Telegram:BotToken` (and optionally `BotUsername`) + `Jwt:Key` in `appsettings.Development.json`; the bot/reminders no-op until a real token is set. Hangfire dashboard at `/hangfire` (dev).
- Frontend (in `/frontend/luy-knhom`): `npm start` (ng serve on `:4200`), `npm run build`. Drop the woff2 fonts into `public/assets/fonts/` (see README there). `apiBase` is same-origin `'/api'` (dev + prod); the ng dev-server proxy forwards `/api` → the backend port above.

## Status (built)
Phases 0.1–8 are implemented & committed: EF data layer + migration, Telegram initData→JWT auth, Transactions, Debts/Persons/Payments, Bakong KHQR generation+share, the full Angular PWA UI, the Telegram bot + Hangfire daily debt reminders, manual debt reminders, and real-time in-app notification center. .NET 10 / Angular 22. Deferred (per hard rule 6): Bakong payment polling (KH-hosted).

## Workflow
Build one phase at a time (see `claude-code-build-prompts.md`). After each phase: build, run, test the happy path, then commit with a clear message. Keep this file updated when a decision changes.
