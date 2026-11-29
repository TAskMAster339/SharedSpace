#!/usr/bin/env bash
set -euo pipefail

if [[ $# != 1 || -z ${1:-} ]]; then
  printf 'Использование: %s EMAIL\n' "$0" >&2
  exit 2
fi

cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.."
env_file=${ENV_FILE:-.env}
if [[ ! -r "$env_file" ]]; then
  printf 'Файл настроек недоступен: %s\n' "$env_file" >&2
  exit 1
fi

compose=(docker compose -f docker-compose.yml --env-file "$env_file")
unset DATABASE_URL
database_url=$("${compose[@]}" config --environment | sed -n 's/^DATABASE_URL=//p')
if [[ -z "$database_url" ]]; then
  printf 'Укажите DATABASE_URL в %s\n' "$env_file" >&2
  exit 1
fi

status=$(
  {
    printf '%s\n' "$database_url"
    cat <<'SQL'
BEGIN;
DO $lock$ BEGIN PERFORM pg_advisory_xact_lock(73421, 18); END $lock$;

WITH target AS (
    SELECT id, role, activated
    FROM users
    WHERE email = lower(btrim(:'email'))
    FOR UPDATE
), promoted AS (
    UPDATE users AS account
    SET role = 'admin', updated_at = clock_timestamp()
    FROM target
    WHERE account.id = target.id AND target.activated AND target.role <> 'admin'
    RETURNING account.id
)
SELECT CASE
    WHEN EXISTS (SELECT 1 FROM promoted) THEN 'promoted'
    WHEN NOT EXISTS (SELECT 1 FROM target) THEN 'missing'
    WHEN EXISTS (SELECT 1 FROM target WHERE NOT activated) THEN 'inactive'
    ELSE 'already_admin'
END;
COMMIT;
SQL
  } | "${compose[@]}" exec -T postgres sh -c '
    IFS= read -r database_url
    exec psql -X -w -qAt --dbname="$database_url" --set=ON_ERROR_STOP=1 --set=email="$1"
  ' sh "$1"
)

case "$status" in
  promoted) printf 'Пользователю %s назначена роль администратора.\n' "$1" ;;
  already_admin) printf 'Пользователь %s уже администратор.\n' "$1" ;;
  missing) printf 'Аккаунт с адресом %s не найден.\n' "$1" >&2; exit 1 ;;
  inactive) printf 'Сначала подтвердите email аккаунта %s.\n' "$1" >&2; exit 1 ;;
  *) printf 'PostgreSQL вернул неизвестный результат назначения роли.\n' >&2; exit 1 ;;
esac
