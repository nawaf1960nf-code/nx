#!/usr/bin/env bash
# يشغّل PostgreSQL 16 مؤقتًا (مثل tests/rls/run.sh) ثم خادم المرحلة 8 الوهمي فوقه، ويبقى في الواجهة حتى يُوقَف.
#
#   bash tests/e2e/phase8-stub/run.sh [stub-port=54398]
#
# عند الخروج: يوقف القاعدة ويمسح مجلدها المؤقت.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../../.." && pwd)"
PGBIN="${PGBIN:-/usr/lib/postgresql/16/bin}"
PGPORT_="${P8_PG_PORT:-54339}"
STUB_PORT="${1:-54398}"

if [ ! -x "$PGBIN/initdb" ]; then PGBIN="$(dirname "$(command -v initdb 2>/dev/null || true)")"; fi
if [ ! -x "$PGBIN/initdb" ]; then
  echo "لم أجد PostgreSQL (initdb). حدّد مساره: PGBIN=/path/to/bin" >&2
  exit 2
fi

WORK="$(mktemp -d "${TMPDIR:-/tmp}/matn-p8.XXXXXX")"
chmod 755 "$WORK"
if [ "$(id -u)" = "0" ]; then
  PGOSUSER="${PGOSUSER:-postgres}"
  chown "$PGOSUSER" "$WORK"
  as_pg() { runuser -u "$PGOSUSER" -- "$@"; }
else
  as_pg() { "$@"; }
fi

STUB_PID=""
cleanup() {
  [ -n "$STUB_PID" ] && kill "$STUB_PID" >/dev/null 2>&1 || true
  as_pg "$PGBIN/pg_ctl" -D "$WORK/data" -m immediate stop >/dev/null 2>&1 || true
  rm -rf "$WORK"
}
trap cleanup EXIT
trap 'exit 0' INT TERM

as_pg "$PGBIN/initdb" -D "$WORK/data" -U postgres -A trust -E UTF8 --locale=C --no-sync >/dev/null
as_pg "$PGBIN/pg_ctl" -D "$WORK/data" -l "$WORK/postgres.log" -w \
  -o "-p $PGPORT_ -k $WORK -c listen_addresses='' -c fsync=off -c max_connections=20" start >/dev/null

export PGHOST="$WORK" PGPORT="$PGPORT_" PGUSER=postgres
cd "$ROOT"
node tests/e2e/phase8-stub/stub.mjs "$STUB_PORT" &
STUB_PID=$!
wait "$STUB_PID"
