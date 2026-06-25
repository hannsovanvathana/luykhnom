# Claude Code — Build Prompts (លុយខ្ញុំ)

**របៀបប្រើ:** paste prompt មួយ phase ក្នុង Claude Code → ទុកឲ្យវាធ្វើ → review diff → build + run + test → `git commit` → ទើបបន្ត phase បន្ទាប់។ កុំ paste ច្រើន phase ម្ដង។

**Tips៖**
- ដាក់ `CLAUDE.md` នៅ root មុនគេ — Claude Code អានវាស្វ័យប្រវត្តិ ហើយគោរព hard rules។
- ប្រើ `/clear` រវាង phase ដែលមិនពាក់ព័ន្ធ ដើម្បីរក្សា context ស្អាត។
- ពេលណា Claude Code ស្នើ change ធំ → សួរវាពន្យល់ផែនការមុន code។
- បន្ទាប់រាល់ phase៖ `git add -A && git commit -m "..."`.

---

## Pre-flight (ធ្វើដោយដៃមុនចាប់ផ្ដើម)
- ដំឡើង .NET SDK (LTS), Node.js LTS, Angular CLI (`npm i -g @angular/cli`).
- SQL Server local (ឬ Docker) កំពុង run។
- បង្កើត Telegram bot តាម `@BotFather` → យក bot token.
- ត្រៀម Bakong account ID (`name@bank`) សម្រាប់ KHQR (phase ក្រោយ).
- Download fonts៖ Poppins (Google Fonts) + MiSans Khmer (Xiaomi) → convert ទៅ woff2.

---

## Phase 0.1 — Repo scaffold
```
Set up a git monorepo for a project called "luy-knhom" with two app folders: /backend (ASP.NET Core Web API, C#) and /frontend (Angular). Add a root README.md describing the project briefly, a root .gitignore covering .NET (bin/obj), Node (node_modules, dist), and IDE files (.vs, .idea, .vscode). Initialise git. Do not create the app projects yet — just the structure, README, and .gitignore. Then show me the tree.
```

## Phase 0.2 — Backend scaffold
```
Inside /backend, create an ASP.NET Core Web API project named LuyKnhom.Api using my installed .NET LTS.

Requirements:
- Minimal hosting model (Program.cs).
- Add NuGet packages: Microsoft.EntityFrameworkCore.SqlServer, Microsoft.EntityFrameworkCore.Tools, Microsoft.AspNetCore.Authentication.JwtBearer, Swashbuckle.AspNetCore.
- Create folders: Entities/, Data/, Auth/, Controllers/, Services/, Dtos/.
- Enable Swagger in Development.
- Add a SQL Server connection string "Default" in appsettings.Development.json pointing to localhost.
- Add a CORS policy "spa" allowing http://localhost:4200 and Telegram web origins; apply it.
- Add GET /api/health returning { status: "ok" }.
- No business logic yet — just a scaffold that builds and runs.

When done: run `dotnet build`, confirm it compiles, and give me the run command.
```

## Phase 0.3 — Frontend scaffold + fonts + design tokens
```
Inside /frontend, create a standalone Angular app named luy-knhom (routing on, SCSS) and add PWA support (@angular/pwa).

Then:
- Create src/assets/fonts/ and add @font-face rules in src/styles.scss for self-hosted woff2: Poppins (400/500/600) and a MiSans Khmer variable font. (I will drop the woff2 files in myself — just wire the @font-face and paths.)
- Define CSS variables in :root for an Apple-clean design system: --font-app: 'Poppins','MiSans Khmer',sans-serif; neutral background/surface/text colors, one accent color, hairline border color, radius tokens. Set html,body to use --font-app with line-height 1.7.
- Add the Telegram script tag <script src="https://telegram.org/js/telegram-web-app.js"></script> to index.html.
- Create environments/environment.ts and environment.development.ts with an apiBase pointing to the backend (http://localhost:5xxx/api).
- Provide HttpClient in app.config.ts.

When done: run the app, confirm it serves, and show me the styles.scss.
```

## Phase 1 — Data layer (EF Core + migration)
```
Implement the data model in LuyKnhom.Api following CLAUDE.md (money as BIGINT minor units, Currency CHAR(3), rate DECIMAL(18,6)).

Create these entities in Entities/ and an AppDbContext in Data/:
- User (Id, TelegramUserId, DisplayName, Username, LanguageCode, CreatedAt)
- Category (Id, UserId FK nullable for system defaults, NameKh, NameEn, Type [income|expense], Icon)
- Transaction (Id bigint, UserId FK, CategoryId FK, Type, AmountMinor bigint, Currency, RateSnapshot decimal(18,6), Note, OccurredAt, CreatedAt)
- Person (Id, UserId FK, Name, Phone, TelegramUserId nullable, BakongAccountId nullable)
- Debt (Id bigint, UserId FK, PersonId FK, Direction [receivable|payable], PrincipalMinor bigint, Currency, DueDate, Status [pending|partial|paid], Note, CreatedAt)
- DebtPayment (Id bigint, DebtId FK, AmountMinor bigint, Currency, KhqrMd5 nullable, PaidAt, Note)
- KhqrInvoice (Id bigint, UserId FK, DebtId FK nullable, AmountMinor bigint, Currency, Md5 unique, QrString, Status [pending|paid|expired], ExpiresAt, CreatedAt)

Use enums for Type/Direction/Status, configured as strings in the model. Add indexes on the foreign keys and on KhqrInvoice.Md5 (unique). Register AppDbContext with the SQL Server provider in Program.cs using the "Default" connection string.

Add a small seeder that inserts default Khmer expense/income categories (e.g. ម្ហូប, កាហ្វេ, ដឹកជញ្ជូន, ប្រាក់ខែ, …) for new users.

Then create the first EF migration "InitialCreate" and apply it. Confirm the tables exist.
```

## Phase 2 — Telegram auth (initData → JWT)
```
Wire up Telegram Mini App authentication. I already have these files (place/merge them):
- backend: Auth/TelegramInitDataValidator.cs, Auth/JwtIssuer.cs, Controllers/AuthController.cs, Entities/User.cs
- frontend: telegram.service.ts, auth.service.ts, auth.interceptor.ts

Backend tasks:
- Register TelegramInitDataValidator and IJwtIssuer/JwtIssuer in DI.
- Configure JWT bearer authentication with TokenValidationParameters from config (Jwt:Key/Issuer/Audience). Call app.UseAuthentication()/UseAuthorization().
- Add Telegram:BotToken and Jwt:* to appsettings.Development.json.
- Ensure AuthController upserts the User and returns a JWT.
- IMPORTANT: confirm the validator excludes BOTH "hash" and "signature" from the data-check-string and checks auth_date freshness.

Frontend tasks:
- Register authInterceptor via withInterceptors in app.config.ts.
- On app startup (root component), call telegram.init() then auth.login(); guard protected routes behind isAuthenticated.

Add a protected GET /api/me endpoint returning the current user's id and display name, and an Angular call that displays it on a debug page. Test the full handshake with Telegram mock data, then with the real bot.
```

## Phase 3 — Transactions (income/expense)
```
Build the income/expense feature end to end, following CLAUDE.md money rules.

Backend (LuyKnhom.Api):
- DTOs: CreateTransactionDto, TransactionDto, MonthlySummaryDto (all amounts as { amountMinor, currency }).
- TransactionService + TransactionsController ([Authorize]):
  - POST /api/transactions (create)
  - GET /api/transactions?month=YYYY-MM (list, newest first)
  - GET /api/transactions/summary?month=YYYY-MM (total balance, income, expense per currency)
  - DELETE /api/transactions/{id}
- Always scope queries to the authenticated user. Store RateSnapshot when currency differs from a base.

Frontend (Angular, Apple-clean per CLAUDE.md):
- Home screen: balance hero (big, tabular-nums), USD/KHR toggle, income/expense summary row, recent transactions grouped list with 0.5px hairlines, bottom tab bar.
- Add-transaction screen: amount keypad, currency, category picker (Khmer labels), note, date.
- Use one accent color, generous whitespace, line-height 1.7, MiSans Khmer + Poppins.

Test: add a few transactions in both currencies, confirm the summary and list are correct.
```

## Phase 4 — Debt module (ជំពាក់ / សង)
```
Build the debt feature following CLAUDE.md.

Backend:
- DTOs + PersonService/PersonsController and DebtService/DebtsController ([Authorize]).
- Persons CRUD (Name, Phone, optional BakongAccountId).
- Debts: create (Direction receivable|payable, PrincipalMinor, Currency, DueDate, PersonId), list (filter by direction/status), get one with payment history.
- Record partial payment: POST /api/debts/{id}/payments → inserts DebtPayment, recomputes Status (pending → partial → paid) from sum of payments.

Frontend:
- Debts tab with two segments: គេជំពាក់ខ្ញុំ (receivable) / ខ្ញុំជំពាក់គេ (payable).
- Debt list rows: person, remaining amount (tabular-nums), due date, status pill.
- Debt detail: amount, payments history, "record payment" action, and (placeholder) a "ទារលុយ / KHQR" button for the next phase.
- Same Apple-clean style.

Test: create a receivable, record two partial payments, confirm status moves to partial then paid.
```

## Phase 5 — KHQR generation + share
```
Add Bakong KHQR generation (generation + share only; payment polling is deferred to a Cambodia-hosted job per CLAUDE.md).

Backend:
- NuGet: Kh.Gov.Nbc.BakongKHQR, QRCoder.
- KhqrService:
  - GenerateForDebt(debtId): builds an IndividualInfo from the user's Bakong account + remaining debt amount + currency, calls BakongKHQR.GenerateIndividual, saves a KhqrInvoice (QrString, Md5, Status=pending, ExpiresAt), and renders a PNG with QRCoder.
- Endpoints ([Authorize]):
  - POST /api/debts/{id}/khqr → returns { invoiceId, qrString, md5, pngBase64 }
  - GET /api/khqr/{invoiceId}/image → returns the PNG.
- Add the user's Bakong account id to their profile (Users table or a settings table) and a settings endpoint to set it.

Frontend:
- On debt detail, "ទារលុយ" generates the KHQR, shows the QR image + amount + person name, and a Share button that shares a ready Khmer message + the QR (use the Telegram share / Web Share API). Also support a deep link t.me/<bot>?start=debt_<id>.

Test: set a Bakong account id, generate a KHQR for a debt, scan it with a banking app to confirm it opens with the right amount.
```

## Phase 6 — Bot + reminders (Phase 1 scope, optional)
```
Add a Telegram bot and scheduled debt reminders.

Backend:
- NuGet: Telegram.Bot, Hangfire.AspNetCore, Hangfire.SqlServer.
- A bot service (long polling for dev / webhook for prod):
  - /start with a deep-link payload debt_<id> → shows the debt + its KHQR.
  - Quick-add: a plain message like "កាហ្វេ 5000" → parse category + amount → create a Transaction for the linked user.
- Configure Hangfire with SQL Server storage.
- A recurring Hangfire job: find debts due today/overdue whose Person has started the bot → send a reminder message + KHQR image. (Bot can only message users who have started it — handle the "not started" case by surfacing a shareable link to the owner instead.)

Test: start the bot, send "កាហ្វេ 5000", confirm a transaction is created; trigger the reminder job manually and confirm a message is sent.
```

---

## After MVP
- Bakong payment polling (`check_transaction_by_md5`) as a KH-hosted Hangfire job → auto-mark invoices paid → insert DebtPayment.
- Scan product + price DB (Phase 2 of the roadmap).
- See `luy-knhom-roadmap.md` for the full prioritised backlog.
