# Running BixyShop locally (fresh start)

Everything here uses deterministic mocks. No real SMS, payment, KYC or supplier calls exist, and a
mock-backed run is never evidence of readiness for real money.

## 1. Prerequisites
- Node.js 24 (`node -v`) and npm 11.
- Docker Desktop (or Docker Engine) with Compose v2 (`docker compose version`).
- Free ports: 5180 (web dev), 4100 (api dev), 55440 (dev db), 55441 (test db), 8180 (compose web; change with `WEB_PORT`).

## 2. Install
```sh
npm install          # from the repo root; installs all workspaces (apps/web, apps/api, packages/shared)
```

## 3. Create your `.env` (you do this by hand)
Copy `.env.example` to `.env` in the repo root yourself. Claude Code never reads or creates `.env`.
The example values are development placeholders; they work locally and the api refuses to start with
them when `NODE_ENV=production`. For real deployments generate secrets:
```sh
node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"   # SESSION_SECRET, OTP_PEPPER
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"      # MFA_ENCRYPTION_KEY
```
To log in locally with the mock SMS, set `DEV_INBOX_ENABLED=true` and pick your own `MOCK_INBOX_PIN`.

## 4. Local development (api and web on the host)
```sh
docker compose -f compose.yaml -f compose.dev.yml up -d db   # Postgres on 127.0.0.1:55440 only
npm run db:migrate                                          # applies apps/api/drizzle/*.sql
npm run admin:provision -w @bixyshop/api -- --phone 09121234567 --name "نام مدیر"
npm run db:seed:demo -w @bixyshop/api                       # optional: fictional, browse-only demo catalog
npm run dev                                                 # web http://localhost:5180, api http://localhost:4100
```
- Catalog (BIXY-02): open store pages with `?fixture=off` to see the API data instead of the design samples. Selling a
  package needs a supplier, a compliance review approved by a second staff member with `settings`, a price and stock
  (`docs/bixy-02-contracts.md`); demo items are never purchasable. Compose: `docker compose exec api npm run db:seed:demo`.
- The api reads the root `.env` (`--env-file-if-exists`); Vite proxies `/api` to the api.
- Provisioning creates or promotes that phone to `super_admin` (no passwords) and prints a one-time
  **enrollment code** (12 characters, valid 24 h, single use, stored only hashed). Log in with OTP, then
  enroll TOTP on the first staff login: the page asks for «کد فعال‌سازی» (that code). Without it, completing
  SMS OTP alone can't bind an authenticator. Re-running the command for an admin who has not enrolled yet
  issues a fresh code. It refuses a second super_admin unless you pass `--additional`.
- A second `enroll/start` within 10 minutes of the first is refused (`MFA_ENROLL_PENDING`), so a pending
  secret can't be swapped silently. Refused starts are audited (`auth.mfa.enroll.refused`).
- Mock OTP codes: `GET /api/dev/sms-inbox?phone=0912...` with header `x-mock-inbox-pin: <MOCK_INBOX_PIN>`
  (only when `DEV_INBOX_ENABLED=true` and `NODE_ENV` is not production; 404 otherwise).
  Wrong PINs: 10 per 10 minutes per IP, then 429 (audited). Staff phones are refused (403, audited `dev_inbox.staff.refused`)
  unless `DEV_INBOX_ALLOW_STAFF=true`; set it in your local override only. The request log drops the query of `/api/dev/` URLs.

## 5. Tests and checks
```sh
npm run test:db:up      # disposable Postgres container bixyshop-testdb on 127.0.0.1:55441 (tmpfs)
npm run typecheck
npm test                # vitest in every workspace; api tests need the test db
npm run build
npm run test:e2e        # E2E smoke + axe against the compose stack, in the Playwright 1.56.0 image (below)
npx playwright install chromium   # once, for test:e2e:dev only
npm run test:e2e:dev    # same tests on the host against the dev servers; starts api (mock values, db bixy_e2e) and web, or reuses running ones
docker compose -f compose.yaml config --quiet
npm run test:db:down    # removes the test container
```

### E2E smoke against the compose stack (`npm run test:e2e`)
- Bring the stack up with a local override that turns on the mock dev inbox and allows staff phones in it
  (`DEV_INBOX_ENABLED=true`, `MOCK_INBOX_PIN`, `DEV_INBOX_ALLOW_STAFF=true`; web built with `WEB_BUILD_MODE=staging`), e.g.
  `docker compose -p bixyqa -f compose.yaml -f <your override>.yml up -d`.
- `E2E_COMPOSE_PROJECT=bixyqa npm run test:e2e` (default project name `bixyshop`). Arguments go to `playwright test`, e.g. `npm run test:e2e -- -g 404`.
- `scripts/e2e-stack.mjs` provisions a fresh staff phone per run with the real CLI inside the api container
  (`--additional`), reads the stack's inbox PIN from the api container, and runs `e2e/` in
  `mcr.microsoft.com/playwright:v1.56.0-noble` (the design-QA image; `@playwright/test` is pinned to 1.56.0) on the
  `<project>_edge` network. Inside the container `http://localhost:8180` is forwarded to `web:8080`, so the page
  origin matches the api's `PUBLIC_ORIGIN`. The staff TOTP secret only exists in the test run's memory (enrolled
  through the UI with the one-time enrollment code); nothing secret is written to the repo.
- Flows: customer OTP sign-in → profile name save → logout; staff OTP → TOTP enroll → `/admin` → logout (S-06);
  a customer on `/admin` is sent back to the store and gets 403 from `/api/admin/*`; an unknown URL shows the
  404 content with `?fixture=off` (C1); mobile menu and search (S-01, S-02); plus C5, ST-01 and ST-04. axe runs on
  every page these flows visit and fails on serious or critical issues.
- The stack keeps OTP throttles: about 6 OTP requests per run against 20 per IP per hour, so at most 3 runs an hour.
- The stack's database keeps earlier runs. One mock national code backs at most one verified account, so the
  BIXY-04 flow picks one of 10 scripted codes per run; when the reviewer approval starts failing with
  `DUPLICATE_IDENTITY`, recreate the bixyqa database volume.
- Windows may reserve the host port 8180 (`netsh interface ipv4 show excludedportrange protocol=tcp`). The test
  does not use the host port, so publish another one and keep the origin:
  `WEB_PORT=8480 COMPOSE_PUBLIC_ORIGIN=http://localhost:8180 docker compose ... up -d`.
Test env values are set inside `apps/api/vitest.config.ts`; tests do not read `.env`.

## 6. Full stack in containers (Compose)
```sh
docker compose up -d --build        # db -> migrate (one-shot) -> api (healthy) -> web
docker compose ps                   # migrate shows "Exited (0)"; api, db, web healthy
```
- Open http://localhost:8180 (published on 127.0.0.1 only). nginx serves the built SPA and proxies `/api` to the api.
- `db` has **no host port** in `compose.yaml`. Add `-f compose.dev.yml` only on your own machine.
- `web` is published on `127.0.0.1` only. nginx believes `X-Forwarded-For` only from `REAL_IP_FROM` (one address
  or CIDR; default `127.0.0.1/32` = no proxy, trust nobody), so a forged header can't reset the per-IP limits.
  Behind your own reverse proxy, set `REAL_IP_FROM` to its address.
- Networks (F-15): `api` sits only on the internal networks `app` (shared with `web`) and `data` (with `db` and
  `migrate`); only `web` is on `edge` with the published port. Internal networks have no egress: a live SMS or
  payment provider will need an egress network for the api.
- Compose reads `${...}` values from the shell or the root `.env`. It always builds `DATABASE_URL` from
  `POSTGRES_USER`/`POSTGRES_PASSWORD`/`POSTGRES_DB` (defaults `bixy`), and sets `HOST=0.0.0.0` and
  `TRUST_PROXY=true` for the api, so the dev values in `.env` for those do not apply.
- Database roles (F-07): `migrate` runs as the owner (`POSTGRES_USER`) and gives the non-owner role `bixy_app`
  LOGIN with `APP_DB_PASSWORD` (default `bixy_app_local`, keep it URL-safe). The api connects as `bixy_app`: full
  DML on app tables, only `SELECT, INSERT` on `audit_events`, no `TRUNCATE`, no DDL. A `BEFORE TRUNCATE` trigger
  stops even the owner from truncating `audit_events`. Tests and host development may keep the owner URL.
- The api's allowed Origin is `http://localhost:${WEB_PORT}` (default 8180), not the 5180 dev server.
- nginx limits `/api/auth/` to 10 requests/s per client address (burst 20) and answers the excess with the
  api's JSON error body (`429 RATE_LIMITED`). The api adds its own per-key limits (OTP verify: 30 per IP per
  10 minutes) and writes one `auth.rate_limited` audit row per key per window.
- Housekeeping: the api process prunes `rate_limit_counters`, expired `otp_challenges` and `sms_outbox` rows
  older than 7 days, at start-up and then hourly (`src/core/prune.ts`). `audit_events` are never deleted.
  Override with `COMPOSE_PUBLIC_ORIGIN`. Keep `POSTGRES_PASSWORD` URL-safe.
- Provision an admin inside the stack:
  `docker compose exec api npm run admin:provision -- --phone 09121234567 --name "نام مدیر"`
- Staff admin commands (F-17; each writes an audit event and ends all of that user's sessions):
  - `docker compose exec api npm run admin:revoke-role -- --phone 09121234567 --role support_agent` (audit `admin.role.change`, change `revoke`)
  - `docker compose exec api npm run admin:block -- --phone 09121234567` (audit `admin.user.block`; the user can't sign in)
  - `docker compose exec api npm run admin:reset-mfa -- --phone 09121234567` (audit `auth.mfa.reset`; clears the
    authenticator and prints a new one-time enrollment code for the next sign-in)
  Exit codes: 0 done, 1 refused (unknown phone, role not held, already blocked, not staff), 2 usage.
- Stop: `docker compose down` (keeps the `db-data` volume). `down -v` deletes the database; only do that on purpose.
- The images run with `NODE_ENV=development` from compose because the only SMS provider is the mock and
  production refuses it. Run bare, the api image defaults to production and fails closed.

## 7. Manual QA (mock)
1. Browse `/` and a game page anonymously.
2. Log in with a phone number: request the code, read it from the dev inbox, verify.
3. As that customer, call `GET /api/admin/me`: expect 403.
4. Log in as the provisioned admin: enroll TOTP (any authenticator app), reach `/admin`.
5. Log out; `/account` and `/admin` redirect to login.
6. Check RTL in a 375px-wide viewport and with keyboard-only navigation.

## 8. Troubleshooting
| Symptom | Fix |
|---|---|
| `Invalid configuration: ...` on api start | A variable is missing in `.env` (names are listed, values never). Compare with `.env.example`. |
| `Unsafe configuration` | `NODE_ENV=production` with mock SMS, dev inbox, placeholder secrets or http origin. Expected; it is a gate. |
| api tests: global setup cannot connect | `npm run test:db:up`, and check nothing else holds 55441. |
| `npm run dev` api: ECONNREFUSED 127.0.0.1:55440 | Start the dev db with `compose.dev.yml` (step 4). |
| `403 CSRF_FAILED` in the compose stack | You opened the site on a different host/port than `PUBLIC_ORIGIN`; set `WEB_PORT` or `COMPOSE_PUBLIC_ORIGIN`. |
| `migrate` exited non-zero | `docker compose logs migrate`; the db credentials in `.env` changed after the volume was created (the volume keeps the first password). |
| Port already allocated | Change `WEB_PORT`, or stop whatever holds 55440/55441. |
| Dev inbox 404 | `DEV_INBOX_ENABLED=true` is required, and the `x-mock-inbox-pin` header must match. |

## 9. Support live chat: Chatwoot pilot (BIXY-06, not approved yet)
Tickets work without any chat provider (default `SUPPORT_PROVIDER=mock`: «شروع گفت‌وگو» opens the ticket form for
members and the contact form for guests). A self-hosted Chatwoot is the implementation path, pending a real pilot
(PRD §8.3: accessibility from Iran, push notifications of the agent app, backups, data terms).
1. Website inbox in Chatwoot: widget colour = the `--brand` token value of `bixyshop-design-handoff/bixy-design/tokens/tokens.css`
   (Chatwoot sets the colour server-side), **attachments off** (business rules §10, the widget's file upload), locale
   Persian, **identity validation (HMAC) enforced**. Copy the website token and the inbox HMAC token.
2. Webhook (Settings → Integrations → Webhooks) to `https://<shop>/api/webhooks/support-provider` with the events
   `conversation_created`, `conversation_status_changed`, `message_created`. The api accepts only requests with
   `x-chatwoot-timestamp` (±300 s) and `x-chatwoot-signature: sha256=<hex HMAC-SHA256(secret, "<timestamp>.<raw body>")>`.
   If the Chatwoot version of the pilot does not sign webhooks this way, put a verifying/signing reverse proxy in
   front (Chatwoot ↔ proxy on a private network); unsigned webhooks are always refused.
3. In your `.env` (by hand): `SUPPORT_PROVIDER=chatwoot`, `LIVE_SUPPORT_ENABLED=true` (refused in staging),
   `CHATWOOT_BASE_URL`, `CHATWOOT_WEBSITE_TOKEN`, `CHATWOOT_HMAC_TOKEN`, `CHATWOOT_WEBHOOK_SECRET`. The browser
   gets only the base URL, website token and the member's signed identity (`GET /api/support/chat`); the web CSP of
   the nginx image must then allow the Chatwoot origin for scripts and frames.
4. Each conversation becomes a native ticket (`channel = chat`, transcript mirrored, replay-safe); a conversation in
   status `open` alerts the support staff once. Agents answer in Chatwoot (web or the phone app).

## 10. Release, backups and launch gate (BIXY-07)
- Release checklist, runbook, encrypted backup/restore drill and the readiness report: `docs/RELEASE.md`.
- Backup: `node scripts/db-backup.mjs backup --project <compose project> --key-file <path outside the repo>`
  (writes `.bixy-backups/*.dump.enc`); drill: `node scripts/db-backup.mjs restore --project <p> --key-file <path> --file <backup> --target <new db name>`.
- CI: `.github/workflows/ci.yml` (typecheck, tests with a PostgreSQL service, builds, `npm audit --omit=dev`, compose config).
- The launch gate (`/admin/settings/modules`, `GET /api/admin/launch-gate`) stays CLOSED; production refuses
  `LIVE_SMS_ENABLED` and `PRODUCTION_CHECKOUT_ENABLED`. No new environment variable in BIXY-07.