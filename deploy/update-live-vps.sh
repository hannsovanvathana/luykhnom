#!/usr/bin/env bash
set -euo pipefail

repo_dir="/home/deploy/luykhnom"
api_dir="/srv/luyknhom/api"
web_dir="/var/www/luyknhom"
backup_root="/home/deploy/deploy-backups"
service_name="luyknhom-api"
timestamp="$(date -u +%Y%m%d_%H%M%S)"
release_dir="$(mktemp -d "/home/deploy/luyknhom-release-${timestamp}.XXXXXX")"
backup_dir="$backup_root/$timestamp"

cleanup() {
  case "$release_dir" in
    /home/deploy/luyknhom-release-*) rm -rf -- "$release_dir" ;;
    *) echo "Refusing to remove unexpected release path: $release_dir" >&2 ;;
  esac
}
trap cleanup EXIT

for path in "$repo_dir/.git" "$api_dir" "$web_dir" /srv/luyknhom/.env; do
  if [[ ! -e "$path" ]]; then
    echo "Required deployment path is missing: $path" >&2
    exit 1
  fi
done

cd "$repo_dir"
if ! git diff --quiet || ! git diff --cached --quiet; then
  echo "The VPS repository has tracked changes. Commit or remove them before deployment." >&2
  exit 1
fi

git fetch origin main
git checkout main
git pull --ff-only origin main
deployed_commit="$(git rev-parse HEAD)"

dotnet publish backend/LuyKnhom.Api.csproj \
  --configuration Release \
  --output "$release_dir/api" \
  /p:UseAppHost=false

(
  cd frontend/luy-knhom
  npm ci
  npm run build
)
mkdir -p "$release_dir/web"
rsync -a frontend/luy-knhom/dist/luy-knhom/browser/ "$release_dir/web/"

mkdir -p "$backup_dir/api" "$backup_dir/web" "$backup_dir/database"
rsync -a "$api_dir/" "$backup_dir/api/"
rsync -a "$web_dir/" "$backup_dir/web/"

set -a
# shellcheck disable=SC1091
. /srv/luyknhom/.env
set +a
sql_password="${DB_SA_PASSWORD:-${MSSQL_SA_PASSWORD:-}}"
if [[ -z "$sql_password" ]]; then
  echo "SQL Server password is missing from /srv/luyknhom/.env." >&2
  exit 1
fi

db_backup="LuyKnhom_${timestamp}.bak"
docker exec luyknhom-sql mkdir -p /var/opt/mssql/backup
docker exec -e SQLCMDPASSWORD="$sql_password" luyknhom-sql \
  /opt/mssql-tools18/bin/sqlcmd -S localhost -U sa -C -b \
  -Q "BACKUP DATABASE [LuyKnhom] TO DISK = N'/var/opt/mssql/backup/$db_backup' WITH COPY_ONLY, INIT, CHECKSUM"
docker cp "luyknhom-sql:/var/opt/mssql/backup/$db_backup" "$backup_dir/database/$db_backup"
docker exec luyknhom-sql rm -f -- "/var/opt/mssql/backup/$db_backup"
chmod 600 /srv/luyknhom/.env "$backup_dir/database/$db_backup"

rollback() {
  echo "Deployment failed; restoring the previous API and frontend." >&2
  sudo systemctl stop "$service_name" || true
  rsync -a --delete "$backup_dir/api/" "$api_dir/"
  rsync -a --delete "$backup_dir/web/" "$web_dir/"
  sudo systemctl start "$service_name"
}

sudo systemctl stop "$service_name"
if ! rsync -a --delete "$release_dir/api/" "$api_dir/" \
  || ! rsync -a --delete "$release_dir/web/" "$web_dir/" \
  || ! sudo systemctl start "$service_name"; then
  rollback
  exit 1
fi

healthy=false
for attempt in {1..30}; do
  if curl --fail --silent http://127.0.0.1:5025/api/health >/dev/null \
    && curl --fail --silent -H 'Host: luyknhom.hannsovanvathana.com' http://127.0.0.1/ >/dev/null; then
    healthy=true
    break
  fi
  sleep 2
done

if [[ "$healthy" != true ]]; then
  rollback
  exit 1
fi

printf '%s\n' \
  "Deployment healthy." \
  "Commit: $deployed_commit" \
  "Backup: $backup_dir"
