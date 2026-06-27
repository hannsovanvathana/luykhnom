# Phase 8 — One-tap debt reminder + KHQR (via bot)

> Goal: turn the debt screen from a passive ledger into **active collection**. A
> `📤 ផ្ញើការរំលឹក` button on a receivable debt: if the debtor uses the bot, DM them
> the reminder + KHQR instantly; otherwise hand the owner a shareable link. Plus an
> `✅ ខ្ញុំបានសង (I paid)` button that notifies the owner to confirm → records the payment.
>
> Reuses everything you already have (`KhqrService`, `ITelegramSender`, the `/start debt_{id}`
> handler). No AI.

## What already exists (reuse, don't rebuild)
- `DebtReminderJob.RunAsync` (Hangfire daily): for each overdue receivable, if `Person.TelegramUserId` is set → `KhqrService.GenerateForDebtAsync` + `SendPhotoAsync` to the debtor; else nudge the owner with `https://t.me/{BotUsername}?start=debt_{id}`.
- `HandleStartAsync` → `SendKhqrForDebtAsync`: opening that deep link already replies with the KHQR photo.
- `DebtService` (remaining/status), `KhqrService.GenerateForDebtAsync(userId, debtId) → KhqrResultDto{ PngBase64, Amount, PersonName, ... }`.
- Bot callback plumbing added in Phase 7 (`HandleCallbackQueryAsync`).

## Scope
1. **Extract** the per-debt reminder logic from `DebtReminderJob` into a shared `DebtReminderService` so the job *and* a new on-demand endpoint use one code path.
2. **`POST /api/debts/{id}/remind`** — manual reminder; returns how it was delivered.
3. **Frontend**: a `📤 ផ្ញើការរំលឹក` button on receivable debts with `remaining > 0`, showing "last reminded …" and falling back to the existing share sheet when the debtor isn't on the bot.
4. **"I paid" loop**: debtor's reminder carries an inline `✅ ខ្ញុំបានសង` button → owner gets `{name} says they paid — confirm?` with a button that records the payment.
5. **Anti-spam**: persist `Debt.LastRemindedAt`; soft-limit manual reminders (default 30 min) and surface it.

**Non-goals:** per-debt reminder schedules/cadence (separate phase), auto-confirm via Bakong polling (KH-hosted, deferred per CLAUDE.md rule 6).

---

## 1. Schema — `Debt.LastRemindedAt`
Add to `Entities/Debt.cs`:
```csharp
public DateTime? LastRemindedAt { get; set; }
```
Migration: `dotnet ef migrations add AddDebtLastRemindedAt` → `dotnet ef database update`.
(Used for the "last reminded" UI, the soft anti-spam limit, and to let the daily job skip just-reminded debts.)

## 2. Shared service — `Services/Bot/DebtReminderService.cs` (new)
```csharp
public enum ReminderChannel { DebtorTelegram, OwnerShare, Skipped }

public record ReminderResult(
    ReminderChannel Channel,
    string Message,            // Khmer status for the UI / owner
    string? ShareUrl,          // t.me deep link when Channel == OwnerShare
    string? KhqrPngBase64,     // so the app can share the QR image too
    DateTime? LastRemindedAt);

public interface IDebtReminderService
{
    // Used by the endpoint (manual=true) and the Hangfire job (manual=false).
    Task<ReminderResult> RemindAsync(long ownerUserId, long debtId, bool manual);
}
```
Logic (one place):
- Load debt + Person + Payments; verify owner; require `Direction == Receivable` and `remaining > 0` (else `Skipped`).
- `manual` + `LastRemindedAt` within `RemindCooldown` (default **30 min**) → return `Skipped` with "បានរំលឹករួចហើយ (សូមរង់ចាំបន្តិច)".
- **Debtor on bot** (`Person.TelegramUserId`): generate KHQR, `SendPhotoAsync` to the debtor with caption + inline `✅ ខ្ញុំបានសង` (`callback_data = debt_paid_{debtId}`). Set `LastRemindedAt`. → `DebtorTelegram`.
- **Else**: build `https://t.me/{BotUsername}?start=debt_{debtId}`; generate KHQR png for the owner to share. Set `LastRemindedAt`. → `OwnerShare` (ShareUrl + KhqrPngBase64).
- Refactor `DebtReminderJob.RunAsync` to call `RemindAsync(d.UserId, d.Id, manual:false)` per due debt (keeps the daily behaviour, now de-duplicated).
- Register `IDebtReminderService` in `Program.cs` (scoped).

## 3. Endpoint — `DebtsController`
```csharp
[HttpPost("{id:long}/remind")]
public async Task<ActionResult<ReminderResult>> Remind(long id)
{
    var r = await _reminder.RemindAsync(User.GetUserId(), id, manual: true);
    return r.Channel == ReminderChannel.Skipped ? BadRequest(new { error = r.Message }) : Ok(r);
}
```
Inject `IDebtReminderService` alongside `IDebtService`.

## 4. "I paid" → owner confirm (bot callbacks)
Extend `HandleCallbackQueryAsync`:
- `debt_paid_{id}` (tapped by **debtor**): look up debt → DM the **owner** (`debt.User.TelegramUserId`): `🔔 {Person.Name} ប្រាប់ថាបានសង {remaining}{cur}។` with inline `✅ បញ្ជាក់ទទួល` (`debt_confirm_{id}`) + `✖️ មិនទាន់`. Answer the debtor: "បានផ្ញើទៅម្ចាស់បំណុល 🙏".
- `debt_confirm_{id}` (tapped by **owner**): `DebtService.RecordPaymentAsync(ownerUserId, id, { remaining, currency, note:"confirmed via bot" })`; edit message → `✅ បានកត់ត្រាការសង`. (Records the full remaining; partials still handled in-app.)

> Security: always re-resolve the user from `cq.From.Id` and verify ownership before any write — never trust the callback id alone.

## 5. Frontend — `debt-detail.ts` + `api.service.ts`
- `api.service.ts`: `remindDebt(id: number): Observable<ReminderResult>` → `POST /debts/{id}/khqr`-style.
- `debt-detail.ts`: in the `actions` block (already gated on `remaining.amountMinor > 0`), add for **Receivable** debts:
  `📤 ផ្ញើការរំលឹក` button → `remind()`:
  - `DebtorTelegram` → toast `បានផ្ញើរំលឹកទៅ {name} 🙏`.
  - `OwnerShare` → reuse the existing `share()` path with `ShareUrl` (+ optional KHQR image) so the owner forwards it in any chat.
  - `Skipped` → show `Message`.
  - Show `បានរំលឹកចុងក្រោយ: {LastRemindedAt | timeago}` under the button.
- Add `lastRemindedAt` to `DebtDto`/`DebtDetailDto` so the screen can render it without a second call.

## Copy (Khmer)
- Debtor reminder caption: `រំលឹក៖ បំណុល {amount} ដល់កំណត់សងហើយ។ សូមជួយសងតាម KHQR ខាងក្រោម។ 🙏`
- Owner share: `ផ្ញើតំណនេះទៅ {name} ដើម្បីទារ៖ {link}`
- Owner "claim": `🔔 {name} ប្រាប់ថាបានសង {amount}។ បញ្ជាក់ទេ?`
- Confirmed: `✅ បានកត់ត្រាការសង {amount}`

## Edge cases
- Debt not receivable / already paid → `Skipped` (button hidden anyway).
- `BotUsername`/`MiniAppUrl` unset → still return ShareUrl if username present; otherwise `Message` tells the owner to set it.
- Debtor blocked the bot → `SendPhotoAsync` swallows the error (already does) → fall back to `OwnerShare`.
- Owner taps confirm twice → second one finds `remaining == 0` → idempotent "already settled".
- KHQR fails (no Bakong account on owner) → reminder still sends text-only; surface "កំណត់គណនី Bakong ដើម្បីភ្ជាប់ KHQR".

## Tests — `tests/` (xUnit, pure where possible)
- `ReminderDecisionTests`: given (direction, remaining, person.TelegramUserId, lastRemindedAt, manual) → expected `ReminderChannel`. Extract the decision into a pure static so it's unit-testable without DB.
- Caption/`ShareUrl` builder tests (formatting + deep-link shape).
- (Optional) endpoint integration test with in-memory `AppDbContext`: receivable+debtor-on-bot → `DebtorTelegram`; no TelegramUserId → `OwnerShare` with a `t.me/...start=debt_{id}` url.

## Acceptance criteria
- [ ] Receivable debt (debtor **on bot**): tap `📤 ផ្ញើការរំលឹក` → debtor receives reminder + KHQR + `✅ ខ្ញុំបានសង`; UI shows "last reminded just now".
- [ ] Debtor taps `✅ ខ្ញុំបានសង` → owner gets a confirm prompt → confirming records the payment and the debt moves to Paid/Partial in the app.
- [ ] Receivable debt (debtor **not on bot**): tap → owner gets a share link (+QR) to forward.
- [ ] Manual reminder within 30 min → friendly "already reminded" message.
- [ ] Daily `DebtReminderJob` still works (now via the shared service).
- [ ] `dotnet build` + tests pass; migration applies.

## Effort & rollout
- **Size:** medium — one migration, one extracted service (+job refactor), one endpoint, two bot callbacks, one frontend button. ~1 focused pass.
- **Risk:** low–medium — additive; the only schema change is a nullable column. Behind the existing bot-token gate.
- **After build:** smoke-test in `@luykhnombot` with a Person that has a `TelegramUserId` vs one without.
