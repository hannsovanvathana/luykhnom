# Running the Mini App — your control panel

Everything you might need to start or change, in one place.

## Start everything (one command)
From the project root in PowerShell:
```powershell
.\start-dev.ps1
```
It launches the backend and frontend. The permanent Cloudflare Tunnel connector is already
installed as the `Cloudflared` Windows service and serves the stable public URL below.

## Where to update things yourself

| What you want to change | Where | How |
|---|---|---|
| **The Mini App URL** | **@BotFather** in Telegram | `/mybots` → `@luykhnombot` → **Bot Settings → Menu Button** (and **Configure Mini App**) → **Edit URL** → `https://luyknhom.hannsovanvathana.com`. Then fully close & reopen the Mini App. |
| **Backend port / settings / bot token** | `backend/appsettings.Development.json` | Edit `Telegram:BotToken`, `Jwt:Key`, etc. Restart backend. |
| **Which backend the app talks to** (dev) | `frontend/luy-knhom/proxy.conf.json` | `target` = `http://localhost:5025`. The app calls `/api` same-origin; this proxy forwards it. Restart `npm start` after changing. |
| **API base URL** | `frontend/luy-knhom/src/environments/environment.development.ts` | `apiBase: '/api'` (same-origin — normally leave as-is). Hot-reloads. |
| **Allowed tunnel hosts** | `frontend/luy-knhom/angular.json` → serve → `allowedHosts` | `true` = any host allowed (needed so tunnels work). |

## Permanent stable URL (stop editing BotFather every restart)
To route the stable hostname through the existing **named tunnel** (`hannsovanvathana.com`),
use the Cloudflare dashboard:

1. **Cloudflare Zero Trust** → **Networks → Tunnels** → your tunnel → **Public Hostname → Add**
2. Subdomain `luyknhom`, domain `hannsovanvathana.com`, Service **HTTP** → `localhost:4200`
3. Put `https://luyknhom.hannsovanvathana.com` in BotFather **once**. Done forever.

(Your existing `webapi.hannsovanvathana.com → VM 192.168.136.128:80` rule is separate and untouched.)

## Health check (is it working?)
```powershell
curl http://localhost:4200/api/me      # expect 401  -> proxy reaches backend
curl http://localhost:5025/api/me      # expect 401  -> backend up
```
Through the public URL, `/` should be 200 and `/api/me` should be 401. A **500** on `/api/me`
means the proxy target is wrong/the backend is down.

## The 3 things that must stay running
1. Backend (`dotnet run`, port 5025)
2. Frontend (`npm start`, port 4200) — only **one** instance; if you see "Port 4200 already in use", answer **N** (it's already running)
3. Cloudflare named-tunnel connector (Windows service `Cloudflared`)
