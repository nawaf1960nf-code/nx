# Second security audit — proofs

Written by the second independent reviewer (`docs/review/security/AUDIT2.md`). Nothing here changes app code.

Database proofs (local PostgreSQL, same harness as `tests/rls`):

    bash tests/rls/run.sh tests/rls/audit2

Guest build (no keys):

    NEXT_DIST_DIR=.next-audit2 npm run build && NEXT_DIST_DIR=.next-audit2 npx next start -p 3270
    PORT=3270 npx playwright test tests/e2e/security-audit2/dataio.spec.ts

Accounts build against the phase-8 stub (real migration functions on local PostgreSQL; **not** Supabase):

    P8_PG_PORT=54349 bash tests/e2e/phase8-stub/run.sh 54398 &
    ENV="NEXT_PUBLIC_SUPABASE_URL=http://localhost:54398 NEXT_PUBLIC_SUPABASE_ANON_KEY=stub-anon-key \
         NEXT_PUBLIC_TURNSTILE_SITE_KEY=stub-site-key NEXT_PUBLIC_SITE_URL=http://localhost:3271 \
         SUPABASE_SERVICE_ROLE_KEY=stub-service-role-key TURNSTILE_SECRET_KEY=stub-turnstile-secret OWNER_EMAILS=owner@matn.test"
    env $ENV NEXT_DIST_DIR=.next-audit2-stub npm run build
    env $ENV TRUSTED_IP_HEADER=x-real-ip NEXT_DIST_DIR=.next-audit2-stub npx next start -p 3271
    MATN_AUDIT2_P8=1 PORT=3271 npx playwright test tests/e2e/security-audit2/phase8-routes.spec.ts --project=desktop

Restart the site server between runs (rate counters live in its memory).
Tests titled `[OPEN …]` pin the current behaviour of an open finding: they are green today and must be inverted when the finding is fixed.
