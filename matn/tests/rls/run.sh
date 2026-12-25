#!/usr/bin/env bash
# اختبار صلاحيات الصف (RLS) ودوال المزامنة على PostgreSQL 16 محلي مؤقت.
#
#   bash tests/rls/run.sh
#
# ينشئ قاعدة مؤقتة في مجلد مؤقت، يطبّق محاكاة سوبابيس ثم ترحيلات supabase/migrations كما هي،
# يشغّل الاختبارات، ثم يوقف القاعدة ويمسح المجلد. لا يحتاج نت ولا حساب سوبابيس ولا npm install.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
PGBIN="${PGBIN:-/usr/lib/postgresql/16/bin}"
PORT="${PGTEST_PORT:-54329}"

if [ ! -x "$PGBIN/initdb" ]; then
  PGBIN="$(dirname "$(command -v initdb 2>/dev/null || true)")"
fi
if [ ! -x "$PGBIN/initdb" ]; then
  echo "لم أجد PostgreSQL (initdb). حدّد مساره: PGBIN=/path/to/bin bash tests/rls/run.sh" >&2
  exit 2
fi

WORK="$(mktemp -d "${TMPDIR:-/tmp}/matn-rls.XXXXXX")"
chmod 755 "$WORK"

# بوستجرس يرفض العمل كـ root: نشغّله بمستخدم النظام postgres.
if [ "$(id -u)" = "0" ]; then
  PGOSUSER="${PGOSUSER:-postgres}"
  if ! id "$PGOSUSER" >/dev/null 2>&1; then
    echo "أنت root ولا يوجد مستخدم نظام '$PGOSUSER'. أنشئه أو شغّل السكربت بمستخدم عادي." >&2
    exit 2
  fi
  chown "$PGOSUSER" "$WORK"
  as_pg() { runuser -u "$PGOSUSER" -- "$@"; }
else
  as_pg() { "$@"; }
fi

cleanup() {
  as_pg "$PGBIN/pg_ctl" -D "$WORK/data" -m immediate stop >/dev/null 2>&1 || true
  rm -rf "$WORK"
}
trap cleanup EXIT

as_pg "$PGBIN/initdb" -D "$WORK/data" -U postgres -A trust -E UTF8 --locale=C --no-sync >/dev/null
as_pg "$PGBIN/pg_ctl" -D "$WORK/data" -l "$WORK/postgres.log" -w \
  -o "-p $PORT -k $WORK -c listen_addresses='' -c fsync=off -c max_connections=30" start >/dev/null

export PGHOST="$WORK" PGPORT="$PORT" PGUSER=postgres PGDATABASE=postgres
export MATN_RLS_PG=1

cd "$ROOT"
set +e
./node_modules/.bin/vitest run --config tests/rls/vitest.config.ts "$@"
STATUS=$?
set -e
if [ "$STATUS" != "0" ]; then
  echo "--- آخر سطور سجل بوستجرس ---" >&2
  tail -n 30 "$WORK/postgres.log" >&2 || true
fi
exit "$STATUS"
