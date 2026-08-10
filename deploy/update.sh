#!/usr/bin/env bash
set -euo pipefail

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
