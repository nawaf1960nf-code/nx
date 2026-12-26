# Second independent security review (2026-12-26)

Reviewer did not write the code. Nothing here is taken from the docs: every "ran" below is a command I executed on this checkout (HEAD of the working tree, uncommitted phase-8 state included). No application code, migration or existing test was modified. Nothing was committed.

**Environment limits.** No real Supabase, Turnstile or Vercel. Database proofs ran on a temporary local PostgreSQL 16 with the real migrations (`tests/rls/run.sh`). HTTP proofs ran on my own production builds: guest build on port 3270, accounts build on port 3271 wired to the repo's phase-8 stub (real migration functions on local PostgreSQL, but **no JWT signature check, no GoTrue, no PostgREST, no Storage**).

## What I ran

| Check | Result |
|---|---|
| `PGTEST_PORT=54341 bash tests/rls/run.sh` (author + first auditor) | 7 files, 133 passed |
| `bash tests/rls/run.sh tests/rls/audit2` (mine) | 2 files, 22 passed |
| `npx vitest run` | 1119 passed |
| `NEXT_DIST_DIR=.next-audit2 npm run build` and stub build | both exit 0 |
| `PORT=3270 npx playwright test tests/e2e/security.spec.ts tests/e2e/auth.spec.ts` | 192 passed (both projects) |
| `tests/e2e/security-audit/csp-runtime-pages.spec.ts` (first auditor) | 6 passed |
| `tests/e2e/security-audit/accounts.spec.ts` (first auditor) | as its README says: 6 passed, **1 failed, 1 skipped** (see RL-01); with `TRUSTED_IP_HEADER=x-real-ip`: 8 passed |
| `tests/e2e/partner.spec.ts`, `trainer.spec.ts` (author, desktop only) | 2 passed, 1 skipped |
| `tests/e2e/security-audit2/phase8-routes.spec.ts` (mine, desktop only) | 6 passed |
| `tests/e2e/security-audit2/dataio.spec.ts` (mine, both projects) | 6 passed |
| `npm audit --omit=dev` | 0 vulnerabilities |
| Git history scan, all 104 commits on all 9 refs | no real secret (details below) |

Not run by me: `tests/e2e/auth-configured.spec.ts`, the rest of the browser suite, the mobile project for phase-8 routes, `npm run lint`, `npm run typecheck` as a whole (only confirmed my files raise no type error).

Convention in my proofs: a test titled `[OPEN …]` asserts the **current** behaviour of an open finding. It is green today and must be inverted when the finding is fixed. All other tests assert the secure behaviour.

## Summary

No critical or high finding. The phase-8 questions asked of me have these answers, each backed by a proof I ran:

- Partner/trainer cannot read body metrics, cycle logs, session notes, readiness, machine labels, nutrition, onboarding answers or any other user (`tests/rls/audit2/phase8.test.ts`, `phase8-routes.spec.ts` leak scan). One exception in spirit: P8-01.
- Invite codes: 60 bits, only a SHA-256 stored, single use under concurrency (two accounts racing one code: exactly one link), replay refused, guessing throttled in the database (10/hour per account) and at the route. No auto-accept; trainer link needs `consent: true` after a peek.
- No link without the client's own call; revocation is immediate, including for objects created before it.
- Comments/proposals to a non-client, via a foreign link, an ended link or a raw client id: refused. A proposal can only be decided by the client, and is applied on the client's device.
- No path to `owner`/admin: `profiles.role` unchanged by any phase-8 function; `/admin` and `/api/admin/*` return 404 to a signed-in normal user (ran with curl on the stub build).
- No user enumeration found through phase-8 functions (ids/emails/full names never returned; only the trainer's chosen display name).
- All 22 public phase-8 RPCs: `SECURITY DEFINER`, `search_path=''`, call `private.require_user()`, not executable by `anon`/`PUBLIC`. All 12 tables (11 + `private.invite_attempts`): RLS on, zero policies, zero table or column grants.
- All partner/trainer routes and methods (22): 401 without session, 403 for foreign/`null`/missing Origin and cross-site fetch metadata, 415/422/413 on bad input, `no-store`.
- Import: `__proto__`/`constructor`/`prototype` at any depth refused, forged `userId` re-owned with new ids and `baseServerRev` dropped, 21 MB refused, hostile HTML strings shown as text on 10 screens with no script execution and no CSP report, CSV export neutralises formula cells.

## Findings (by severity)

### RL-01 — medium (deployment-dependent) — one visitor can lock login/signup for everyone when no trusted IP header is configured
- **Attacker can:** on any host that is not Vercel and has no `TRUSTED_IP_HEADER`, every visitor is the single address `"untrusted"`; 20 login requests in 15 minutes from one client make `/api/auth/login` return 429 for all users.
- **Where:** `lib/auth/rate-limit.ts:110-115`, `lib/env/schema.ts:41-46`.
- **Proof (ran):** the first auditor's `tests/e2e/security-audit/accounts.spec.ts`, started exactly as its README says, fails in the second project with 429 because the first project used up the shared bucket. Passes 8/8 once the server has `TRUSTED_IP_HEADER=x-real-ip`.
- **Note:** the author documents this (KNOWN_ISSUES #69). On Vercel the header is automatic; whether Vercel overwrites a client-sent `x-vercel-forwarded-for` is **not verifiable here**.
- **Fix:** in production refuse to start with accounts configured and no trusted header (`envProblems`), or fall back to per-account/per-email limits only instead of one global bucket. Fix the README of the first audit's proof.

### AUD-12b — medium — any signed-in account can fill the database through `sync_ops`
- **Attacker can:** insert unlimited rows straight into `public.sync_ops` with the public key and own session (about 2.6 KB per row; 2000 rows / 5 MB in one statement in my run). The table is outside the per-row size check and the 500k-row quota added for AUD-12. On a small plan a full database stops sync for everyone.
- **Where:** `supabase/migrations/20261225000200_sync.sql:177-196` (grant insert + own-row policy, no trigger, no cap).
- **Proof (ran):** `tests/rls/audit2/aud-recheck.test.ts` › `[OPEN AUD-12b]`.
- **Fix:** revoke direct `insert` on `sync_ops` from `authenticated` (only `sync_push` should write it), or add a size check plus a per-user row cap and purge.

### D-01 — medium — an import file with a malformed active program breaks the main screens
- **Attacker can:** give a user a "program/export" file whose `userPrograms[].program` passes the import check but has, for example, `blocks` that is not an array. After import, Today, Program, Progress, Coach and Calendar show "This page couldn't load" on every visit. No data is lost and no code runs; "Undo import" in `/settings/data` restores the app. With an account, the record is also queued for sync; whether it then breaks the user's other devices (which have no undo) was **not checked**.
- **Where:** `lib/data-io/schemas.ts:143-155` (`days: z.array(safeJson)`, comment says the engine validates at display; it does not).
- **Proof (ran):** `tests/e2e/security-audit2/dataio.spec.ts` › `[OPEN D-01]` (passes on both projects).
- **Fix:** validate the full program shape at import (the engine's own program schema), and make the program readers fall back to "no active program" instead of throwing.

### P8-01 — low — trainer receives the client's whole stored program object, not a field list
- **Attacker (trainer) gets:** every key the client's device stored under `program` (item notes, tips, any extra key), verbatim. SECURITY.md says shared output is built "field by field from a fixed list"; that is true for sessions and sets, not for the program.
- **Where:** `supabase/migrations/20261226000700_partner_trainer.sql:836` and `:916`.
- **Proof (ran):** `tests/rls/audit2/phase8.test.ts` › `[OPEN P8-01]`.
- **Fix:** project the program server-side to the outline the trainer UI uses (ids, names, sets, targets), or state in the consent text that program notes are included.

### P8-02 — low — the client's audit trail keeps only the last 100 events and the trainer can push entries out
- **Attacker (trainer) can:** after viewing, add and delete 50 comments; the client's "who saw what" list no longer shows `viewed`/`consented`.
- **Where:** same migration `:1169` (`limit 100`).
- **Proof (ran):** `phase8.test.ts` › `[OPEN P8-02]`.
- **Fix:** paginate; or keep the first/last `viewed` per link pinned; or collapse comment add/delete pairs.

### P8-03 — low — no database ceiling on rows created by repeated RPC calls
- **Attacker can:** call RPCs directly on Supabase (bypassing the site's route limit): 300 `trainer_enable` calls → 300 event rows; 100 invite create/revoke cycles → 100 invites + 200 events. Same class for proposals (withdraw and re-propose, up to 64 KB each; total cap not found — the proposal case itself was **not proven by test**).
- **Where:** `…000700_partner_trainer.sql:566-581` and invite functions.
- **Proof (ran):** `phase8.test.ts` › `[OPEN P8-03]`.
- **Fix:** per-account daily caps inside the functions (the `invite_attempt_ok` pattern), and no event when nothing changed.

### P8-04 — low — trainer can change the displayed name after consent, with direction/zero-width characters, silently
- **Attacker (trainer) can:** get consent as "Coach A", then rename to anything (including U+200F, U+202E-like spoofing characters); the client sees the new name and gets no event.
- **Where:** `…000700_partner_trainer.sql:581`; name filter in `…000600_audit.sql:311` does not apply here and itself misses U+200E/U+200F/U+061C/U+200B/U+2028 (AUD-11b).
- **Proof (ran):** `phase8.test.ts` › `[OPEN P8-04]`; `aud-recheck.test.ts` › `[OPEN AUD-11b]`.
- **Fix:** one shared name check that also rejects those code points; log a `trainer_renamed` event to linked clients.

### P8-05 — low — partner chooses the time-zone offset, so "trained today" becomes a time probe
- **Attacker (partner with `today` shared) can:** call `partner_overview` with offsets from −720 to +840 and learn within which hour the other person's last session started, although only a yes/no was shared.
- **Where:** `…000700_partner_trainer.sql:121`, `:394`, `:425`.
- **Proof (ran):** `phase8.test.ts` › `[OPEN P8-05]`.
- **Fix:** compute the day in the data owner's stored time zone, not the caller's.

### P8-06 — low — an account disabled by the owner stays readable by its trainer/partner and cannot revoke
- **Where:** `…000700_partner_trainer.sql:93` (`require_user` refuses the disabled client; views do not check the client's state).
- **Proof (ran):** `phase8.test.ts` › `[OPEN P8-06]`.
- **Fix:** treat links of a disabled account as suspended in the view functions.

### AUD-08 (residual) — low — phone-number oracle, 5 probes a day per confirmed account
- Declared by the author as partial. **Proof (ran):** `aud-recheck.test.ts` › AUD-08.

### Info
- **I-1** Partner accept has no "who invited me" preview (the trainer flow has one). Default shares are all off, so the damage is an unwanted link only. Read in code, not proven by test.
- **I-2** `already_linked` / `too_many_links` answers reveal that a guessed code is valid; irrelevant at 60 bits. Read in code.
- **I-3** `POST /api/trainer/invite` reads no body, so it has no content-type barrier; the Origin check is its only CSRF defence (it holds: `phase8-routes.spec.ts`).
- **I-4** `private.is_staff(uuid)` is executable by any signed-in user: tells whether a given UUID is staff (`…000100_core.sql:82-98`). Proven in `phase8.test.ts` catalog test only as "granted"; impact needs a known UUID.
- **I-5** Body weights shared with a trainer are stored in plain text on the server (`trainer_shared_weights`), unlike the encrypted `body_metrics`. Opt-in, deleted when sharing stops (deletion checked by the author's test, not mine).
- **I-6** Trainer mode cannot be switched off once enabled. Read in code.
- **I-7** `trainer_share_weights` with a date such as `2026-13-45` passes the regex and fails in the cast (generic 502). Read in code, not run.
- **I-8** For a non-foreign import file, `rev`/`baseServerRev` from the file are kept. A silent server overwrite would need the victim's record UUIDs and the record missing locally. Theoretical; not proven.
- **I-9** SECURITY.md is out of date: it says AUD-13 `/lab` is "not fixed" (it is: `/lab*` return 404 and `app/lab` is gone) and quotes old test counts (109; now 133).
- **I-10** `.env.example` lists `ANTHROPIC_API_KEY` (empty), which no code reads.
- **I-11** The first auditor's proofs entered git in the same commit as the fixes (`44d888c`), so history cannot show whether they were weakened. By reading, they state the secure expectation of AUDIT.md.

## Status of the first audit's fixes

| Id | Status | Evidence I ran |
|---|---|---|
| AUD-01 | Holds on stubs. Real mail links, `/auth/callback` (PKCE): not verifiable here | `accounts.spec.ts` (first auditor) 8/8 with trusted header; code read of confirm route + link-intent cookie |
| AUD-02 | Holds | `csp-runtime-pages.spec.ts` 6/6; build pinned 1004 static pages |
| AUD-03 | Partial, as declared. Site signup uses the service key (`app/api/auth/signup/route.ts:33`); no client `signUp(`. The real protection is a Supabase dashboard switch: not verifiable | grep; code read |
| AUD-04 | Holds | `aud-recheck.test.ts` AUD-04 |
| AUD-05 | Holds only with a trusted IP header (RL-01) | `accounts.spec.ts` |
| AUD-06 | Holds on stub; real domain not verifiable | `accounts.spec.ts` |
| AUD-07 | Holds; side effect is RL-01. Vercel header behaviour not verifiable | `accounts.spec.ts` |
| AUD-08 | Partial, as declared (5 probes/day) | `aud-recheck.test.ts` |
| AUD-09 | Holds | `aud-recheck.test.ts` |
| AUD-10 | Holds on local PostgreSQL. I confirmed the author's own doubt: in a read-only transaction the logging policy fails (error 25006), so on real Storage the result is either "no read" or "works"; unknown which | `aud-recheck.test.ts` |
| AUD-11 | Holds for the listed characters; gap AUD-11b (U+200E, U+200F, U+061C, U+200B, U+2028 accepted; null birth date accepted) | `aud-recheck.test.ts` |
| AUD-12 | Holds for the six sync tables; gap AUD-12b (`sync_ops`). Storage limits not verifiable | `aud-recheck.test.ts` |
| AUD-13 | Fixed (docs say otherwise) | `/lab`, `/lab/ui`, `/lab/body`, `/lab/home-a` → 404 on port 3270 |
| AUD-14 | Holds | `aud-recheck.test.ts` |

## The 18 items of SECURITY.md, re-graded

| # | Item | Grade | Evidence |
|---|---|---|---|
| 1 | Service keys hidden | Verified (local) | stub secrets and their values absent from `.next-audit2-stub/static`; names only in server bundle |
| 2 | Environment variables | Verified (local) | unit suite; only 5 `NEXT_PUBLIC_` names, none secret; start-up check read in `lib/env/schema.ts` |
| 3 | Admin routes checked on server | Verified on stub | signed-in normal user: `/admin`, `/api/admin/*` → 404; AUD-09 proof. Real JWTs: not verifiable |
| 4 | Session check on every data route | Verified on stub for all 22 partner/trainer route+methods; other routes by the author's suite, which I did not run in the accounts build | `phase8-routes.spec.ts` |
| 5 | RLS on every table with tests | Verified (local PostgreSQL) | 133 + 22 tests; catalog checks |
| 6 | Server-side input validation | Verified on stub for phase 8 | `phase8-routes.spec.ts` (20 bad bodies → 422, 413, 415) |
| 7 | XSS | Verified for the paths I drove (trainer name/comment/proposal on `/trainer/mine`; imported strings on 10 screens); not every screen | both e2e files |
| 8 | Rate limiting | Partial | works with a trusted header; RL-01 without; direct Supabase calls bypass the site (AUD-03, P8-03) |
| 9 | CORS | Verified (local) | foreign Origin → 403, no `access-control-allow-origin`, preflight 403 |
| 10 | Security headers | Verified (local) | headers read with curl; `security.spec.ts` |
| 11 | Debug off | Verified (local) | no `x-powered-by`, no source maps in static output, errors return codes only (`lib/server/api.ts:224` logs route + code) |
| 12 | Dependencies | Verified today | `npm audit --omit=dev`: 0 |
| 13 | Dead code / lab pages | Verified fixed; SECURITY.md text contradicted (stale). Duplicate `ad-slot` not checked | curl |
| 14 | Exposed files | Verified (local) | 25 paths → 404; `security.spec.ts` |
| 15 | Database hardening | Partial | holds except AUD-12b, AUD-11b; SSL, backups, pg_cron, Security Advisor not verifiable |
| 16 | No home-made password system, no credential logging | Verified by reading + stub; the single `console.error` prints route and code only. Real sign-up/confirm/recovery/Google: not verifiable |
| 17 | Git history free of secrets | Verified by pattern scan (no `gitleaks`/`trufflehog` installed) | below |
| 18 | Independent review | This is the second pass; phase 8 reviewed. `lib/crypto` (vault) was **not reviewed** by me |

## Secrets

- Scanned every added line in `git log --all -p` (104 commits; local `main`, the working branch, and 7 `origin/*` branches; 726,507 lines) for AWS, GitHub, Slack, Google, Stripe, JWT, Supabase `sb_`, OpenAI/Anthropic, Resend, Turnstile, Vercel, Twilio, SendGrid, PEM blocks, URLs with passwords, and `KEY/SECRET/TOKEN/PASSWORD = value` assignments. Values were never printed.
- Matches, all placeholder-shaped: `hrms/.env.example` on `origin/claude/enterprise-hrms-system-6kbnq6` (commit `55327c82`: a localhost database URL with a password part and JWT/S3 values containing "change"-type words); root `.env.example` (`fd4b9f23`); root `README.md` (`ce22b6cd`); `matn/tests/e2e/security-audit/README.md` (stub values). No JWT, PEM or provider-format key anywhere.
- Only `.env`-type files ever committed: three `.env.example`. `matn/.env.example` has empty values. No `.env*` file other than the example exists in `matn/`.
- Logging: one `console.*` in app code (`lib/server/api.ts:224`), route name and error code only.
- Limit: pattern scan only; a secret in an unknown shape would be missed.

## Cannot be verified without real services

- Supabase Auth: sign-up by service key plus confirmation mail, mail links, recovery, PKCE callback, Google, session cookie attributes on the real domain, JWT signature validation (the stubs do not check signatures).
- That "Allow new users to sign up" is off in the dashboard (the whole of AUD-03), and CAPTCHA/limits on direct Supabase calls.
- PostgREST behaviour for the phase-8 RPCs (exposure of `private` schema, error mapping), and that RLS/grants are identical after `supabase db push`.
- Storage: read policy that logs (AUD-10), size and MIME limits, nested-folder deletion.
- `pg_cron` purge jobs, backups, enforced SSL, Security Advisor.
- Turnstile: real token verification and the escalation step.
- Vercel: that `x-vercel-forwarded-for` cannot be set by the client, that `proxy.ts` rewrites and headers apply identically, HSTS on the real domain, rate-limit store across instances.

## Not checked (by choice of time)

`lib/crypto` vault design; service-worker caching of signed-in pages; `lib/run/**` beyond confirming geolocation is denied by `Permissions-Policy`; the run CSV import path (JSON import only); whether a server-rejected imported record can starve the sync outbox (code suggests back-off per item; not proven); photo sharing beyond the database proof; phase-8 UI on the mobile project.

## Files added by this review

- `tests/rls/audit2/phase8.test.ts`, `tests/rls/audit2/aud-recheck.test.ts`
- `tests/e2e/security-audit2/phase8-routes.spec.ts`, `tests/e2e/security-audit2/dataio.spec.ts`, `tests/e2e/security-audit2/README.md` (how to run)
- this file
