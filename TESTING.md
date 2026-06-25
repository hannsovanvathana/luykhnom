# Testing លុយខ្ញុំ

Two levels: **(A) run it locally** to sanity-check it boots, then **(B) open it as a
real Telegram Mini App** to actually use it.

---

## Prerequisites
- SQL Server running on `localhost` (the `LuyKnhom` DB + migrations already applied).
- .NET 10 SDK, Node 20+, Angular CLI.
- A tunnel tool for the real-Telegram test — either:
  - **cloudflared** (no account): https://developers.cloudflare.com/cloudflare-tunnel — `cloudflared tunnel --url ...`, or
  - **ngrok**: https://ngrok.com — `ngrok http ...`.
- Fonts dropped into `frontend/luy-knhom/public/assets/fonts/` (see the README there). Not required to function, but the UI falls back to a system font without them.

---

## A. Run it locally (sanity check)

**Backend** (terminal 1):
```powershell
cd "D:\HSV\Project 3\backend"
dotnet run
```
- API: http://localhost:5023
- Swagger: http://localhost:5023/swagger
- Health: http://localhost:5023/api/health  → `{"status":"ok"}`
- Hangfire dashboard: http://localhost:5023/hangfire

**Frontend** (terminal 2):
```powershell
cd "D:\HSV\Project 3\frontend\luy-knhom"
npm start
```
- App: http://localhost:4200

> In a plain browser the app will show the **login screen** ("open in Telegram"),
> because startup validates Telegram `initData` and a browser isn't inside Telegram.
> That's expected — use path **B** to actually use the UI. (Health/Swagger above
> already prove the backend works.)

---

## B. Open it as a real Telegram Mini App

### 1. Create the bot
1. In Telegram, talk to **@BotFather** → `/newbot` → follow prompts.
2. Copy the **bot token** (looks like `123456:ABC-DEF...`).
3. Note the **bot username** (e.g. `luy_knhom_bot`).

### 2. Configure the backend
Edit `backend/appsettings.Development.json`:
```json
"Telegram": {
  "BotToken": "PASTE_YOUR_REAL_TOKEN",
  "BotUsername": "your_bot_username",
  "AuthDateMaxAgeSeconds": 86400
},
"Jwt": { "Key": "use-a-long-random-32+char-secret", "Issuer": "luy-knhom", "Audience": "luy-knhom", "LifetimeMinutes": 43200 }
```
Setting a real token also **activates the bot** (long-polling quick-add + `/start debt_<id>`)
and the daily Hangfire reminder job.

### 3. Make both the app and the API reachable over HTTPS

A Telegram Mini App must load over **HTTPS**, and the page's API calls must also reach
your backend. The simplest reliable setup is **two tunnels**:

**Tunnel the backend** (terminal 3):
```powershell
cloudflared tunnel --url http://localhost:5023
# → gives e.g. https://api-xxxx.trycloudflare.com
```

**Point the frontend at that backend URL** — edit
`frontend/luy-knhom/src/environments/environment.development.ts`:
```ts
export const environment = {
  production: false,
  apiBase: 'https://api-xxxx.trycloudflare.com/api',
};
```

**Allow the frontend origin in CORS** — in `backend/Program.cs`, the `spa` policy
currently lists `http://localhost:4200`. Add your frontend tunnel origin (step below),
or for testing relax it to allow any origin:
```csharp
policy.SetIsOriginAllowed(_ => true).AllowAnyHeader().AllowAnyMethod();
```
(Then restart the backend.)

**Tunnel the frontend** (terminal 4) — start `npm start` first, then:
```powershell
cloudflared tunnel --url http://localhost:4200
# → gives e.g. https://app-yyyy.trycloudflare.com
```

> Angular dev-server blocks unknown hosts. If the tunnel page errors with
> "host not allowed", start the frontend with:
> `npm start -- --host 0.0.0.0 --disable-host-check`
> (or add `"allowedHosts": ["all"]` under the serve options).

### 4. Register the Mini App URL with BotFather
In **@BotFather**:
- `/newapp` → pick your bot → give it a title/description/photo → when asked for the
  **Web App URL**, paste your **frontend** tunnel URL (`https://app-yyyy.trycloudflare.com`).
- (Optional) `/setmenubutton` → set the same URL as the bot's menu button so users can
  launch it from the chat.

### 5. Open and test
Open your bot in Telegram and tap the Mini App (menu button or the app link). On launch
it calls `telegram.init()` → `auth.login()` and you should land on the **Home** screen.

Walk the happy path:
1. **Add a transaction** (the `+` tab): pick expense/income, amount, currency toggle,
   a Khmer category, save → it appears on Home and updates the balance/summary.
2. **Debts** tab → switch the two segments (គេជំពាក់ខ្ញុំ / ខ្ញុំជំពាក់គេ).
   *(There's no "new debt" form screen yet — create a debt via Swagger/the API, or ask me
   to add the screen.)* Open a debt → **record a payment** (status moves
   pending → partial → paid).
3. **Settings** → set your **Bakong account** (`name@bank`).
4. Back in a debt detail → **ទារលុយ / KHQR** generates the QR; **Share** sends the QR +
   a Khmer message via Telegram/Web Share.
5. **Bot quick-add**: message the bot `កាហ្វេ 5000` → it records an expense for your
   linked account and replies with a confirmation.
6. **Deep link**: open `https://t.me/<your_bot>?start=debt_<id>` → the bot replies with
   that debt's KHQR.

---

## Notes
- **Bakong payment auto-confirmation is intentionally not built** (hard rule #6): polling
  `check_transaction_by_md5` only works from a Cambodia-hosted server. KHQR generation +
  share is complete; scanning the QR with a banking app opens it with the right amount.
- The daily reminder job runs at 08:00 server time. To trigger it on demand, use the
  Hangfire dashboard (`/hangfire` → Recurring jobs → `debt-reminders` → "Trigger now").
- Single-origin alternative (one tunnel, no CORS): build the Angular app and serve its
  `dist/` from the backend, then tunnel only the backend so `apiBase` is `/api`. Ask me
  to wire static-file serving if you want that.
