# Phase 7 — Bot Quick-Add (upgrade)

> Goal: turn the bot into a **daily habit**. Let a user log money by texting the bot —
> `កាហ្វេ 5000`, `+50000 ប្រាក់ខែ`, `$3.50 lunch` — with instant confirmation and one-tap **Undo**.
>
> This **upgrades** the existing basic quick-add (single number + keyword, KHR expense only).
> No schema changes. Rule-based only — **no AI/NLP** (per CLAUDE.md "do NOT build").

## What already exists (do not rebuild)
- `backend/Services/Bot/QuickAddParser.cs` — `Parse(text) → QuickAdd(Keyword, AmountMinor)`; one number, optional `k`, KHR only, always **expense**.
- `backend/Services/Bot/TelegramBotHostedService.cs` → `HandleQuickAddAsync` — matches a category by `NameKh.Contains`, inserts a `Transaction` directly via `AppDbContext`, replies with a plain `✅` text.
- Bot polling only handles `UpdateType.Message`.

## Scope of this phase
1. **Income vs expense** detection.
2. **KHR + USD** (with decimals → cents).
3. **Smarter category matching** (Khmer synonym table + two-way contains).
4. **Confirmation message with inline buttons**: `↩️ មិនយក (Undo)` + `✏️ កែ (Edit in app)`.
5. **Undo** via `CallbackQuery` (deletes the just-created transaction).
6. Route quick-add through **`ITransactionService.CreateAsync`** (centralised validation + rate snapshot) instead of a raw `db.Add`.
7. Updated `/help` + `/start` copy documenting the `+` (income) and `$` (USD) formats.

**Non-goals:** multiple transactions per message, debt creation via text, natural-language dates, editing amount inside chat. (Future phases.)

---

## 1. Parser rewrite — `QuickAddParser.cs`

New result record:
```csharp
public record QuickAdd(
    string Keyword,
    long AmountMinor,
    string Currency,            // "KHR" | "USD"
    TransactionType Type);      // Income | Expense
```

`Parse(string? text) → QuickAdd?` rules (pure, deterministic, unit-tested):

| Concern | Rule |
|---|---|
| **Amount token** | regex find first number: integer/decimal, optional thousands `,`, optional `k`/`K` suffix. Rest of string = keyword. Accept `amount keyword` **or** `keyword amount`. |
| **Currency** | `$`, `usd`, `dollar`, `ដុល្លារ` anywhere → **USD**. `៛`, `riel`, `រៀល` or nothing → **KHR**. |
| **Type** | leading `+` → Income; leading `-` → Expense. Else if keyword ∈ income set (`ប្រាក់ខែ`, `បៀវត្ស`, `ចំណូល`, `salary`, `income`, `លក់`, `sale`) → Income. Else Expense. |
| **k suffix** | `5k`, `5.5k` → ×1000. |
| **KHR amount** | strip `,`; round to **whole riel** (ignore decimals). |
| **USD amount** | strip `,`; `value × 100` → **cents** (round). |
| **Reject** | no number, or amount ≤ 0, or keyword-only → return `null`. |

> ⚠️ Fix the current decimal bug: today the parser strips **all** `.` so `3.50` becomes `350`.
> Decimals must be currency-aware (KHR rounds, USD → cents).

## 2. Category matcher — `QuickAddCategoryMatcher.cs` (new, static)
Mirror the frontend keyword map in `frontend/.../core/category-icon.ts` so chat and UI agree.
```csharp
// keyword (lowercased Khmer/English) → canonical category NameKh used in the seed
static IReadOnlyDictionary<string,string> Synonyms; // កាហ្វេ/coffee→"កាហ្វេ & ភេសជ្ជៈ", ម្ហូប/food→"ម្ហូបអាហារ", …
```
Matching order in the handler:
1. exact synonym hit → look up that category for the user (`UserId == null || == user.Id`, matching `Type`).
2. two-way `Contains` against `Category.NameKh` (existing behaviour) for the resolved `Type`.
3. no match → save **uncategorised**, keyword becomes the `Note`, and the confirmation appends `(គ្មានប្រភេទ — កំណត់ក្នុងកម្មវិធី)`.

## 3. Handler changes — `TelegramBotHostedService.cs`
- `ExecuteAsync`: `AllowedUpdates = [UpdateType.Message, UpdateType.CallbackQuery]`; add a `CallbackQuery` branch in `HandleUpdateAsync`.
- `HandleQuickAddAsync`:
  - use new `QuickAdd` (Type + Currency).
  - resolve USD rate from config (`Telegram:UsdToKhrRate`, default `4100m` to match the frontend) for the `RateSnapshot`.
  - call `ITransactionService.CreateAsync(user.Id, new CreateTransactionDto(...))` → returns the saved `TransactionDto` (gives the new id for Undo/Edit).
  - reply via new `SendQuickAddConfirmAsync(chatId, dto, todayTotalForType)`.
- New `SendQuickAddConfirmAsync` — inline keyboard:
  - `↩️ មិនយក` → `callback_data = "qa_undo_{txId}"`.
  - `✏️ កែ` → `WebAppInfo { Url = $"{MiniAppUrl}#/edit/{txId}" }` (deep-link; app already has an `/edit/:id` route).
- New `HandleCallbackQueryAsync`:
  - parse `qa_undo_{id}`; verify the tx belongs to the caller's user; `ITransactionService.DeleteAsync`; `AnswerCallbackQuery("បានលុប")`; `EditMessageText` → `↩️ បានលុបប្រតិបត្តិការ` with buttons removed.

## 4. Confirmation copy (Khmer)
- Expense: `✅ ចំណាយ 5,000៛ · កាហ្វេ` + line `ថ្ងៃនេះ៖ 23,000៛`
- Income: `✅ ចំណូល +50,000៛ · ប្រាក់ខែ`
- Uncategorised: `✅ ចំណាយ 2,000៛ (គ្មានប្រភេទ — កំណត់ក្នុងកម្មវិធី)`
- Undo tapped: edit message → `↩️ បានលុបប្រតិបត្តិការ` (no buttons)
- Parse fail / not linked: keep existing messages.

## 5. Config
`appsettings.json` / `appsettings.Development.json`:
```json
"Telegram": { "UsdToKhrRate": 4100 }
```
Add `decimal UsdToKhrRate { get; set; } = 4100m;` to `TelegramOptions`.

---

## Tests — `backend/Tests` (xUnit) `QuickAddParserTests`
Pure parser, no DB needed:

| Input | Expect |
|---|---|
| `កាហ្វេ 5000` | Expense, KHR, 5000, kw "កាហ្វេ" |
| `5k coffee` | Expense, KHR, 5000 |
| `5.5k` | Expense, KHR, 5500 |
| `12,500 ម្ហូប` | Expense, KHR, 12500 |
| `$3.50 lunch` | Expense, USD, 350 |
| `lunch 3.50$` | Expense, USD, 350 |
| `+50000 ប្រាក់ខែ` | **Income**, KHR, 50000 |
| `ប្រាក់ខែ 900000` | **Income**, KHR, 900000 (income keyword) |
| `៛2000 ទឹក` | Expense, KHR, 2000 |
| `ប្រាក់ខែ` | `null` (no amount) |
| `   ` / `hello` | `null` |

(Optional) handler integration test with an in-memory `AppDbContext`: create → confirm dto id → undo deletes.

## Acceptance criteria
- [ ] `កាហ្វេ 4000` → bot replies success **with Undo + Edit buttons**; the tx shows on Home in the app.
- [ ] Tapping **Undo** deletes it and edits the message.
- [ ] `+50000 ប្រាក់ខែ` books an **income**; `$3.50 lunch` books **USD 350 cents** with rate snapshot.
- [ ] Unknown keyword still saves (uncategorised) and says so.
- [ ] `dotnet build` + all parser tests pass.
- [ ] No-op when bot token is unset (unchanged).

## Effort & rollout
- **Size:** small-to-medium — one parser rewrite, one matcher, ~3 handler methods, callback wiring, tests.
- **Risk:** low — additive, behind the existing token gate, no migration.
- **After build:** update `/help` + `/start` copy; smoke-test in your own Telegram chat with `@luykhnombot`.
