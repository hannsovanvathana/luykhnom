# Deployment guide — all free tiers

Stack: **GitHub** (code) → **MongoDB Atlas** (database) → **Railway** (backend API) →
**Cloudflare Pages** (frontend). ~30 minutes total.

## 1. Push to GitHub

```bash
# the repo is already initialized locally with an initial commit
git remote add origin https://github.com/<you>/luykhnom.git
git push -u origin main
```

## 2. MongoDB Atlas (database)

1. https://www.mongodb.com/cloud/atlas → create a free **M0** cluster (Singapore region is closest to Cambodia)
2. Database Access → add a user with password
3. Network Access → "Allow access from anywhere" (0.0.0.0/0 — Railway IPs change)
4. Copy the connection string: `mongodb+srv://user:pass@cluster.xxx.mongodb.net/luykhnom`

## 3. Railway (backend)

1. https://railway.app → New Project → Deploy from GitHub repo
2. Settings → **Root Directory: `backend`** (important — monorepo)
3. Variables → add:
   - `MONGODB_URI` = the Atlas connection string
   - `JWT_SECRET` = a long random string
   - `CORS_ORIGIN` = your Pages URL (add after step 4, e.g. `https://luykhnom.pages.dev`)
   - optional: `TELEGRAM_BOT_TOKEN`, `TELEGRAM_BOT_USERNAME`, `GOOGLE_CLIENT_ID`,
     `BAKONG_ACCOUNT_ID`, `BAKONG_TOKEN`, `REMINDER_DAYS_BEFORE`
4. Settings → Networking → Generate Domain → note it (e.g. `luykhnom-api.up.railway.app`)
5. Check `https://<railway-domain>/api/health` returns `{"status":"ok","db":"configured"}`

(Render.com works identically if you prefer it — build `npm install && npm run build`,
start `npm run start:prod`.)

## 4. Cloudflare Pages (frontend)

1. First, edit `frontend/src/environments/environment.prod.ts` — set `apiBase` to
   `https://<your-railway-domain>/api`, commit, push
2. https://dash.cloudflare.com → Workers & Pages → Create → Pages → connect the repo
3. Build settings:
   - **Root directory**: `frontend`
   - **Build command**: `npm run build`
   - **Build output directory**: `dist/frontend/browser`
4. Deploy → you get `https://<project>.pages.dev`
5. Go back to Railway and set `CORS_ORIGIN=https://<project>.pages.dev`

## 5. Activate integrations (each is optional)

- **Telegram login + reminders**: @BotFather → `/setdomain` → your `pages.dev` domain.
  Set `TELEGRAM_BOT_TOKEN` + `TELEGRAM_BOT_USERNAME` in Railway.
- **Google Sign-In**: in the Google Cloud OAuth client, add the `pages.dev` URL to
  *Authorized JavaScript origins*. Set `GOOGLE_CLIENT_ID` in Railway.
- **Bakong KHQR**: register at https://api-bakong.nbc.gov.kh → set `BAKONG_ACCOUNT_ID`
  (QR generation) and `BAKONG_TOKEN` (payment checks). Token lasts ~3 months —
  renew via `/v1/renew_token`.

## Notes

- The cron reminders run inside the Railway process — keep it on a plan that doesn't
  sleep, or reminders sent at 09:00 may be delayed until the next request wakes it.
- Custom domain later: add it in Pages → update BotFather `/setdomain`, Google origins,
  and `CORS_ORIGIN`.
