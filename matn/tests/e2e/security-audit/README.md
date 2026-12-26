# Security audit proofs

Written by the independent reviewer (see `docs/review/security/AUDIT.md`). Every test states the
**secure** expectation, so it fails today and turns green when the finding is fixed.

Plain build (guest mode, no keys):

    NEXT_DIST_DIR=.next-audit npm run build && NEXT_DIST_DIR=.next-audit npx next start -p 3235
    PORT=3235 npx playwright test tests/e2e/security-audit/csp-runtime-pages.spec.ts

Accounts "enabled" against the local fake Supabase (same env as tests/e2e/auth-configured.spec.ts, other ports):

    node tests/e2e/auth-stub/supabase-stub.mjs 54397 &
    node tests/e2e/security-audit/audit-stub.mjs 54398 54397 &
    ENV="NEXT_PUBLIC_SUPABASE_URL=http://localhost:54398 NEXT_PUBLIC_SUPABASE_ANON_KEY=stub-anon-key \
         NEXT_PUBLIC_TURNSTILE_SITE_KEY=stub-site-key NEXT_PUBLIC_SITE_URL=http://localhost:3236 \
         SUPABASE_SERVICE_ROLE_KEY=stub-service-role-key TURNSTILE_SECRET_KEY=stub-turnstile-secret OWNER_EMAILS=owner@matn.test \
         TRUSTED_IP_HEADER=x-real-ip"
    env $ENV NEXT_DIST_DIR=.next-audit-stub npm run build
    env $ENV NEXT_DIST_DIR=.next-audit-stub npx next start -p 3236
    MATN_AUDIT_STUB=1 PORT=3236 npx playwright test tests/e2e/security-audit/accounts.spec.ts

`TRUSTED_IP_HEADER=x-real-ip` was added after the second audit (RL-01): a production server with accounts now refuses
to start without a trusted address header, and without it both browser projects shared one address bucket.

`audit-stub.mjs` is a front for the owner's stub that adds `/auth/v1/verify` and records `sync_push` bodies.
It is a fake: it shows how **this site's code** behaves, not how Supabase behaves.

Database proofs: `bash tests/rls/run.sh tests/rls/audit`
