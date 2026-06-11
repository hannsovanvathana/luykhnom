# លុយខ្ញុំ (LuyKhnom) — គ្រប់គ្រងចំណូលចំណាយ

Personal income/expense manager for Cambodia: dual currency (KHR ៛ / USD $), Khmer-first UI,
Bakong KHQR payments, and a debt reminder system with Telegram bot integration.

## Structure

```
frontend/   Angular 22 + Tailwind v4 + Tabler icons (no emoji)
backend/    NestJS API — JWT auth, MongoDB (Mongoose), Bakong KHQR, Telegram bot, cron reminders
docs/       Verified Bakong/KHQR reference (official NBC PDFs + distilled notes)
```

## Run it

```bash
# Frontend → http://localhost:4200
cd frontend && npm start

# Backend with a throwaway in-memory MongoDB (no setup needed, data lost on stop)
cd backend && npm run start:devdb

# Backend with a real database (after creating a free MongoDB Atlas cluster)
cd backend && cp .env.example .env   # fill MONGODB_URI, JWT_SECRET, ...
cd backend && npm start
```

Without `MONGODB_URI` the API boots in health-only mode (`GET /api/health`) so the
frontend can be developed standalone. Transactions currently also work offline via
localStorage; debts require login + database.

## Backend API

| Method | Route | Notes |
|---|---|---|
| POST | `/api/auth/register` | `{email, password, name}` → JWT |
| POST | `/api/auth/login` | → JWT (30 days) |
| GET | `/api/transactions` | JWT required |
| POST/DELETE | `/api/transactions[/:id]` | |
| GET | `/api/debts?status=pending\|overdue\|paid` | |
| POST/PATCH/DELETE | `/api/debts[/:id]` | |
| POST | `/api/debts/:id/remind` | Sends Telegram message with fresh KHQR (24h expiry) |
| POST | `/api/debts/:id/check-payment` | Bakong `check_transaction_by_md5`; auto-marks paid |
| POST | `/api/debts/:id/mark-paid` | Manual (cash repayment) |

Automatic reminders: cron daily 09:00 (Asia/Phnom_Penh) — debts due within
`REMINDER_DAYS_BEFORE` days and overdue ones. Borrower linking: share the debt's
`telegramDeepLink` (t.me/<bot>?start=<code>); a per-minute poller maps /start codes
to chat ids.

## Integrations (all optional via .env — see backend/.env.example)

- **Bakong KHQR**: `BAKONG_ACCOUNT_ID` enables QR generation (offline SDK);
  `BAKONG_TOKEN` enables payment status checks. Register at https://api-bakong.nbc.gov.kh.
  Implementation reference: [docs/bakong-khqr-notes.md](docs/bakong-khqr-notes.md).
- **Telegram**: create a bot via @BotFather → `TELEGRAM_BOT_TOKEN`, `TELEGRAM_BOT_USERNAME`.

## Tests

```bash
cd backend && npm run test:e2e   # full API flow against in-memory MongoDB
```

## Design system (frontend)

Kantumruy Pro font (Nunito Sans only inside KHQR cards per NBC guideline) · Tabler icons,
never emoji · primary #0F6E56, income #1D9E75, expense #D85A30, Bakong red #E1232E reserved
for KHQR · bottom nav + FAB under 1024px, sidebar above · animations 120–350ms,
transform/opacity only, `prefers-reduced-motion` respected.
