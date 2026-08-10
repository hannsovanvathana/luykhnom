#!/usr/bin/env bash
set -euo pipefail

# The existing Vultr host uses systemd for the API and host Nginx for Angular.
# Keep that proven layout and preserve its SQL volume when it is detected.
if [[ -d /srv/luyknhom/api && -d /var/www/luyknhom ]] \
  && systemctl list-unit-files luyknhom-api.service --no-legend 2>/dev/null | grep -q luyknhom-api; then
  exec bash "$(dirname "$0")/update-live-vps.sh"
fi

app_dir="${LUYKNHOM_APP_DIR:-/opt/luyknhom}"
cd "$app_dir"

if [[ ! -f .env ]]; then
  echo "Missing $app_dir/.env. Copy deploy/env.example to .env and fill in the secrets." >&2
  exit 1
fi

git fetch origin main
git checkout main
git pull --ff-only origin main

docker compose config --quiet
docker compose build --pull
docker compose up -d --remove-orphans
docker compose ps

for attempt in {1..30}; do
  if curl --fail --silent --show-error http://127.0.0.1/api/health >/dev/null; then
    echo "LuyKnhom deployment is healthy."
    exit 0
  fi
  sleep 2
done

echo "Deployment did not become healthy within 60 seconds." >&2
docker compose logs --tail=100 api web >&2
exit 1
