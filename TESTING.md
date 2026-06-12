# Local testing guide

## Prerequisites
Node.js v20+ (no MongoDB install needed — an in-memory MongoDB is bundled for dev/tests).

## 1. Start the backend (terminal 1)

```powershell
cd backend
npm run start:devdb
```

Wait for `MongoDB ready at ...` then check http://localhost:3000/api/health →
`{"status":"ok","db":"configured"}`.

> The dev database lives in memory — data is wiped when you stop the process.
> For persistent data, set `MONGODB_URI` in `backend/.env` (copy `.env.example`)
> and run `npm start` instead.

## 2. Start the frontend (terminal 2)

```powershell
cd frontend
npm start
```

Open http://localhost:4200.

## 3. Manual test checklist

1. **Logged out**: + button → add an expense → appears on dashboard (browser-only storage)
2. **Register**: កំណត់ → ចូលគណនី → បង្កើតគណនី tab → name/email/password (6+ chars)
3. **Migration**: after login, the logged-out transaction is now in the database (see បញ្ជី)
4. **Receipt photo**: + → fill form → ថតរូប ឬជ្រើសរើស (logged-in only) → save →
   photo icon in the list opens the image. Files land in `backend/uploads/` (or R2 when configured)
5. **Debts**: បំណុល → create with due date → filters → actions:
   - រំលឹក → "Borrower has no Telegram chat linked" is the EXPECTED error without a bot
   - បានសង marks paid; edit/delete work
6. **Logout/login round-trip**: data leaves the UI on logout, returns from the API on login
7. **Responsive**: resize across 1024px — bottom nav ↔ sidebar

## 4. Automated tests

```powershell
cd backend
npm run test:e2e     # 36 tests, ~3s: auth, social login crypto, transactions,
                     # debts lifecycle, uploads, path-traversal protection
```

## 5. Production builds (sanity check)

```powershell
cd frontend && npx ng build
cd backend && npm run build
```

## Troubleshooting

| Problem | Fix |
|---|---|
| Port 3000 in use | `Get-NetTCPConnection -LocalPort 3000 \| % { Stop-Process -Id $_.OwningProcess -Force }` |
| Port 4200 in use | `npm start -- --port 4201` |
| App says "មិនអាចភ្ជាប់ទៅ API" | Backend not running — step 1 |
| Tests re-download MongoDB | Binary cache lives in `backend/node_modules/.cache/mongodb-memory-server/` — preserved unless node_modules is deleted |
| Reminders/KHQR/social buttons missing | They activate when their keys exist in `backend/.env` — see `.env.example` |
