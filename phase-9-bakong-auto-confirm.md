# Phase 9 — Auto-confirm payment on បំណុល (Bakong polling)

> Goal: when someone pays a debt's KHQR via Bakong, the app **detects it automatically**,
> records the payment, flips the debt to Partial/Paid, and DMs the owner — no manual
> "record payment" tap. The QR screen shows a live "✅ បានទទួលប្រាក់" without refreshing.
>
> This is the feature CLAUDE.md **rule 6** deferred. It is now buildable, with two hard
> external prerequisites (below).

## ⚠️ Prerequisites (only you can provide)
1. **Bakong Developer API token** — register your email at the Bakong Developer portal (NBC) to receive a Bearer token. The feature **no-ops without it** (gated like the bot token).
2. **Cambodia-hosted server** — Bakong's Open API (`api-bakong.nbc.gov.kh`) is **geo-restricted to Cambodian IPs**. The server that polls (your Windows host / VM behind `webapi.hannsovanvathana.com`) must have a Cambodian internet IP. If you're in Cambodia, this works as-is.

## Why a new HTTP client (not the SDK)
`Kh.Gov.Nbc.BakongKHQR` 1.0.0.16 exposes only: `GenerateIndividual`, `GenerateMerchant`,
`Decode`, `DecodeNonKHQR`, `Verify`, `GenerateDeepLink`. **No transaction check.** So we call
Bakong's Open API directly:
- `POST {base}/v1/check_transaction_by_md5` — body `{ "md5": "<md5>" }`
- `POST {base}/v1/check_transaction_by_md5_list` — body `["md5a","md5b",…]` (batch; preferred)
- Header `Authorization: Bearer <token>` on both.
- Response envelope `{ responseCode, responseMessage, errorCode, data }`; `responseCode == 0` (+ a non-null `data`) means **PAID**. `errorCode`/non-zero means not-found-yet or error.

## What already exists (reuse)
- `KhqrService.GenerateForDebtAsync` already persists a `KhqrInvoice { Md5, Status=Pending, DebtId, AmountMinor, Currency, ExpiresAt }`.
- `DebtPayment` already has a `KhqrMd5` column.
- `DebtService.RecordPaymentAsync` records a payment and recomputes debt status.
- `ITelegramSender` for the owner DM. Hangfire is wired (daily reminder job).

## Scope
1. **`BakongOptions`** + config gate.
2. **`IBakongPaymentService`** — typed `HttpClient` calling the Open API (single + list).
3. **`KhqrPollingJob`** (Hangfire recurring) — checks open invoices, settles paid ones, expires old ones.
4. **Idempotent settlement** — never double-record a payment for the same md5.
5. **In-app live status** — `GET /api/khqr/{invoiceId}/status`; the debt-detail QR panel polls it and flips to "✅ បានទទួលប្រាក់".
6. Owner **bot notification** on auto-confirm.

**Non-goals:** merchant webhooks (Bakong push) — polling is simpler and fits the dev setup; refund handling.

---

## 1. Config — `BakongOptions`
```csharp
public class BakongOptions
{
    public const string SectionName = "Bakong";
    public string ApiBaseUrl { get; set; } = "https://api-bakong.nbc.gov.kh";
    public string ApiToken { get; set; } = string.Empty;     // empty => feature disabled
    public int PollIntervalSeconds { get; set; } = 20;
    public int InvoiceMaxAgeHours { get; set; } = 24;        // stop polling after this
}
```
`appsettings.Development.json`:
```json
"Bakong": { "ApiToken": "" }
```

## 2. Service — `Services/BakongPaymentService.cs`
```csharp
public interface IBakongPaymentService
{
    bool IsEnabled { get; }
    Task<bool> IsPaidAsync(string md5, CancellationToken ct = default);
    Task<IReadOnlyDictionary<string,bool>> IsPaidBatchAsync(IEnumerable<string> md5s, CancellationToken ct = default);
}
```
- Registered with `AddHttpClient<IBakongPaymentService,BakongPaymentService>()`; base address + Bearer from `BakongOptions`.
- `IsEnabled = !string.IsNullOrWhiteSpace(token)`.
- POST to `check_transaction_by_md5_list`, parse `responseCode==0` per entry → `md5 -> paid`.
- On HTTP 401 → log a clear "Bakong token expired/invalid — renew it" warning (tokens expire; renewal is manual for v1 via the portal / `/v1/renew_token`).
- Defensive: timeouts, swallow transient errors (return not-paid), never throw into the job.

## 3. Job — `Services/Bot/KhqrPollingJob.cs`
- Registered as a Hangfire **recurring** job every `PollIntervalSeconds` (e.g. `RecurringJob.AddOrUpdate("khqr-poll", … Cron.Minutely)` or a custom interval via a loop), only if `IBakongPaymentService.IsEnabled`.
- Each run:
  1. Load `KhqrInvoices` where `Status == Pending` AND `CreatedAt > now - InvoiceMaxAgeHours`.
  2. Mark any with `ExpiresAt < now` → `Status = Expired`.
  3. Batch the rest through `IsPaidBatchAsync`.
  4. For each **paid** invoice with a `DebtId`:
     - **Idempotency:** skip if a `DebtPayment` with that `KhqrMd5` already exists.
     - `DebtService.RecordPaymentAsync(invoice.UserId, invoice.DebtId, { invoice.AmountMinor, invoice.Currency, KhqrMd5 = invoice.Md5, Note = "Bakong auto-confirm" })`.
     - `invoice.Status = Paid`.
     - DM the owner via `ITelegramSender`: `✅ បានទទួលប្រាក់ {amount} ពី {personName}។ បំណុល{ paid in full ? "សងរួចរាល់" : "សងខ្លះ" }។`
- Add a **unique index on `DebtPayment.KhqrMd5`** (filtered, where not null) as a hard guard against double-settlement → migration `AddDebtPaymentKhqrMd5Unique`.

## 4. In-app live status
- `KhqrController` (or extend the debts KHQR endpoint): `GET /api/khqr/{invoiceId}/status` → `{ status: "Pending"|"Paid"|"Expired", debtId }` (owner-scoped).
- Frontend `debt-detail.ts`: while the `khqr()` panel is shown, poll the status every ~4s (RxJS `interval` + `switchMap`, stop on Paid/Expired or when leaving). On `Paid` → swap the QR for `✅ បានទទួលប្រាក់`, haptic, and reload the debt so balances update. This is what makes it feel "auto."
  - Stop polling on destroy; cap the polling window (e.g. 15 min) to match the QR's usefulness.

## Edge cases
- Token unset → service disabled, job not scheduled, app behaves exactly as today (manual record still works).
- Server not in Cambodia → API calls fail/timeout → invoices stay Pending; log a one-time warning. (No data harm.)
- Underpayment/overpayment: Bakong returns the actual paid amount — record what the invoice expected (v1). (Future: read the real amount from `data`.)
- Duplicate QR for same debt: each generation is its own invoice/md5; the md5-unique guard prevents double-counting across them.
- Expired token mid-run → 401 handling + warning; invoices remain Pending and settle once renewed.

## Tests — `tests/`
- `BakongResponseParserTests` (pure): map sample Open-API JSON (`responseCode 0` vs error) → paid/not-paid; batch shape.
- Settlement idempotency (in-memory `AppDbContext`): same md5 polled twice → exactly one `DebtPayment`.
- Status endpoint returns owner-scoped status only.

## Acceptance criteria
- [ ] With a valid token from a Cambodia IP: pay a debt's KHQR → within one poll cycle the debt shows the payment, status flips Partial/Paid, owner gets a DM, and the open QR screen auto-updates to ✅ — no manual tap.
- [ ] Same md5 never recorded twice (idempotent).
- [ ] Expired invoices flip to Expired and stop being polled.
- [ ] Token unset → no-op; manual "record payment" still works.
- [ ] `dotnet build` + tests pass; migrations apply.

## Effort & rollout
- **Size:** medium — one options class, one HTTP service, one polling job, one status endpoint + frontend polling, two migrations (md5 unique + any status), tests.
- **Risk:** low for the codebase (additive, gated). The real risk is **external**: token validity + Cambodia IP.
- **Rollout:** add the token to `appsettings.Development.json`, confirm the server's IP is Cambodian, watch the first live payment settle.
