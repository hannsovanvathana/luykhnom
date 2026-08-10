# VPS deployment

Production runs as three Docker Compose services on the Vultr Ubuntu VPS:

`Cloudflare Tunnel -> web (Nginx/Angular) -> api (ASP.NET Core) -> sql (SQL Server)`

Only ports 80 and 5025 are bound to `127.0.0.1`; SQL Server is never published on the host.

## First setup

1. Install Docker Engine and the Compose plugin from Docker's official Ubuntu repository.
2. Clone `main` to `/opt/luyknhom`.
3. Copy `deploy/env.example` to `.env`, fill in the secrets, and run `chmod 600 .env`.
4. Run `docker compose up -d --build`.
5. Configure the Cloudflare Tunnel published application for `luyknhom.hannsovanvathana.com` to use `http://localhost:80`.

Do not commit `.env`, tokens, passwords, or API keys.

## Updates

Run:

```bash
cd /opt/luyknhom
bash deploy/update.sh
```

The script only accepts a fast-forward update from `origin/main`, rebuilds the images, starts the stack, and verifies `/api/health` locally.

## Useful checks

```bash
docker compose ps
docker compose logs --tail=100 api web sql
curl -i http://127.0.0.1/api/health
systemctl status cloudflared
```

Back up the `sql_data` volume/database off the VPS before destructive maintenance or host replacement.

## Existing live VPS layout

The established Vultr server uses SQL Server in Docker, ASP.NET Core through
`luyknhom-api.service`, and Angular through host Nginx. `deploy/update.sh` detects that layout and
runs `deploy/update-live-vps.sh` automatically. The live updater:

- requires a clean, fast-forwardable `main` checkout;
- builds both applications before downtime;
- creates API, frontend, and SQL Server backups under `~/deploy-backups`;
- replaces only `/srv/luyknhom/api` and `/var/www/luyknhom`;
- restores the prior release automatically if local health checks fail.
