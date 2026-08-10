# លុយខ្ញុំ (luy-knhom / My Money)

A Khmer-first personal finance app for the Cambodian market: income/expense tracking, debt
management (money owed / to collect), and Bakong KHQR payment collection. Delivered as a
Telegram Mini App + Bot, sharing one backend with a PWA.

## Monorepo structure

```
.
├── backend/    ASP.NET Core Web API (C#, .NET LTS) — LuyKnhom.Api
├── frontend/   Angular standalone app (Mini App + PWA) — luy-knhom
├── CLAUDE.md   Project rules & context (hard rules, conventions)
└── claude-code-build-prompts.md   Phased build plan
```

## Stack
- **Frontend:** Angular (standalone) — serves both the Telegram Mini App and the PWA.
- **Backend:** ASP.NET Core Web API (.NET LTS) + EF Core.
- **Database:** SQL Server (fallback: PostgreSQL — provider swap only).
- **Bot:** C# `Telegram.Bot`.
- **Payments:** Bakong KHQR (`Kh.Gov.Nbc.BakongKHQR` + `QRCoder`).
- **Jobs:** Hangfire (SQL Server store).
- **Files:** Cloudflare R2 (S3-compatible).

## Production deployment

The repository includes production Docker images for Angular/Nginx and ASP.NET Core, plus a Docker Compose stack with SQL Server. See [`deploy/README.md`](deploy/README.md) for first-time VPS setup, safe updates, and health checks. Runtime secrets belong only in the VPS `.env` file and must never be committed.

## Getting started
Build one phase at a time per `claude-code-build-prompts.md`. After each phase: build, run,
test the happy path, then commit.

- **Backend:** `cd backend` → `dotnet build` → `dotnet run`
- **Frontend:** `cd frontend` → `npm start` (ng serve)

See `CLAUDE.md` for the hard rules (money stored as integer minor units, Khmer-first UI, etc.).
