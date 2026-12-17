# BixyShop release checklist, runbook and readiness report (BIXY-07)

**The production launch gate is CLOSED.** Everything below runs on deterministic mocks. No PSP, SMS, KYC, chat,
hosting or supplier/publisher approval exists, so nothing here is evidence of readiness for real-money transactions.

## 1. Release checklist (every release)
1. `git rev-list --all --count` > 0 and a clean tree; the release commit is on `main`.
2. `npm ci`, then `npm run typecheck`, `npm test` (needs `npm run test:db:up`), `npm run build`,
   `npm run build:staging -w @bixyshop/web`, `npm audit --omit=dev --audit-level=high` (CI runs the same, `.github/workflows/ci.yml`).
3. `docker compose --env-file .env.example -f compose.yaml config --quiet`.
4. Images built one at a time (`docker build -f apps/api/Dockerfile -t bixyshop-api:<tag> .`, then the web image).
5. E2E on a fresh stack (`docs/RUNNING.md` §5): `E2E_COMPOSE_PROJECT=<p> npm run test:e2e`.
6. `npm run qa:design`: every failing variant listed in `docs/design-qa-deltas.md`.
7. Encrypted backup of the target database taken and its restore drill passed (§3) before migrating.
8. Migrations: the one-shot `migrate` service applies `apps/api/drizzle/*.sql` in order (journal
   `drizzle/meta/_journal.json`) as the database owner; the api connects as `bixy_app` (no DDL, no TRUNCATE, append-only
   audit). Migrations are forward-only; a rollback is a restore of the pre-migration backup plus the previous images.
9. `GET /api/health` is `ok` and `GET /api/admin/launch-gate` shows the expected items.
10. Status documents updated with facts only (PROJECT_STATUS, IMPLEMENTATION_STATUS, REQUIREMENTS_TRACEABILITY, DECISIONS).

## 2. Configuration and secrets
- The api validates its environment at start (`apps/api/src/config.ts`) and prints variable names, never values.
  Production refuses: mock SMS, the dev inbox, insecure cookies, a non-https origin, placeholder or weak secrets, and
  every live gate (`LIVE_PAYMENT_ENABLED`, `LIVE_KYC_ENABLED`, `LIVE_SMS_ENABLED`, `PRODUCTION_CHECKOUT_ENABLED`);
  staging refuses every `LIVE_*` gate and production checkout.
- Secrets live only in the deployment's secret store (Coolify `SERVICE_PASSWORD_*`, or the host's root `.env` that a
  developer creates outside the repository). `.env.example` holds placeholders only. No secret goes to the browser,
  logs (pino redaction), audit metadata (redaction) or backups' file names.
- One root secret (`MFA_ENCRYPTION_KEY`) derives the TOTP, code-vault and KYC-vault keys (HKDF). Before real codes or
  identities: dedicated keys with versioning and a re-encrypt tool (DECISIONS 2026-12-15).
- Rate limits (PostgreSQL counters): OTP per IP (/64) 20/h, per phone+requester 5/h, per phone 10/h, global SMS
  budget, 24 h lock after 15 wrong codes; TOTP 5 wrong per window; payments 20 per 10 min per user; contact form per
  IP and per contact; CSV export 20/h; data export 5/h; deletion request 2/day. nginx `limit_req` on `/api/auth/`.

## 3. Backups and restore (encrypted)
- `node scripts/db-backup.mjs backup --project <compose project> --key-file <path>` dumps (`pg_dump -Fc`) inside the db
  container and encrypts in memory with AES-256-GCM; the plain dump never touches disk. Output `.bixy-backups/` (git-ignored).
- `node scripts/db-backup.mjs restore --project <p> --key-file <path> --file <backup> --target <new db>` restores into a
  NEW database only (an existing name is refused), then prints table/row counts of the restored and the live database.
- The key file (32 random bytes, base64) is kept apart from the backups (a different machine or vault). Losing it makes
  every backup unreadable; a changed or damaged backup refuses to decrypt (GCM tag).
- Promoting a restored database (production incident): stop `api`, rename databases (`ALTER DATABASE … RENAME`) as the
  owner, run `migrate`, start `api`, check `/api/health`, audit the incident. Two people (one with `settings`).
- **Drill evidence (2026-12-17, local mock stack `bixyqa9`):** backup written, restore into `bixy_restore_drill1` matched
  the live counts (tables, users, orders, audit events, migrations), a second restore into the same name was refused,
  a wrong key was refused. Re-run at acceptance on `bixyqa11` (restore into `bixy_restore_b07` = live: 55 tables,
  7 users, 2 orders, 59 audit events, 12 migrations; existing name and wrong key refused). See IMPLEMENTATION_STATUS.
- **Untested / blocked:** scheduled backups (cron or the host's job runner), off-site copy, retention of backups,
  RPO/RTO targets (PRD §12 asks for them before sign-off; not approved), a restore on the production hosting.

## 4. Operations runbook
- **Alerts** (`ops_alerts`, dashboard «هشدارهای عملیاتی»): stale rate → publish a rate (`/admin/rates`); low stock → add
  a batch; provider down → check `/api/health`, consider the emergency pause; support backlog → assign tickets;
  overdue row → claim it in the queue; payment unanswered → reconciliation keeps retrying, finance checks the PSP panel;
  SMS dead letter → check the SMS provider. Acknowledge after acting (audited).
- **Emergency pause** (`/admin/settings/modules`, `settings`): «توقف فروش» closes sale everywhere; «توقف ثبت سفارش و
  پرداخت» keeps the store visible. Paid orders keep being fulfilled and refunded. A reason is required and audited.
- **Staff**: invite / role / deactivate / 2FA reset in `/admin/settings/staff` (or the F-17 CLI). Codes are handed over
  privately, never by SMS. A departing colleague: deactivate (sessions end at once).
- **Background jobs** (in-process, every minute): pricing schedule, payment reconciliation, order expiry and holds,
  support SLA, SMS outbox (retry 1/2/4/8 min, dead letter after 5), ops sweep; hourly housekeeping prune. Several api
  replicas are safe (row locks, SKIP LOCKED, unique dedupe keys).
- **Webhooks**: payment and support callbacks are HMAC-signed with a timestamp window and unique event ids (replays
  are inert); KYC callbacks the same.
- **Low connectivity**: no critical path loads an overseas host (E2E simulation with every other host blocked).

## 5. Manual and real-provider tests (not automatable here)
- Real devices on Iranian mobile networks (Persian RTL, SMS OTP delivery time, IRR/toman labels) — **manual, not done**.
- Real PSP sandbox and production verification, real SMS delivery, KYC vendor matching, chat vendor pilot — **blocked**
  on contracts.
- Penetration test and dependency/security scan by a third party before launch — **not done**.

## 6. Release readiness report (2026-12-17, branch `stage/bixy-07`)

| Gate | Status | Evidence |
|---|---|---|
| Typecheck / unit + integration tests / builds | PASS | see IMPLEMENTATION_STATUS BIXY-07 checks |
| Seeded mock E2E: purchase, support, refund | PASS (mock) | `e2e/smoke.spec.ts` BIXY-05, BIXY-06, BIXY-07 tests |
| RBAC and staff 2FA block unauthorized staff | PASS | `staff-security.test.ts` admin RBAC (every `/api/admin` route), `ops.test.ts` role sections, E2E finance colleague |
| Operational alerts fire and dedupe | PASS (mock) | `ops.test.ts` «operational alerts», «SMS outbox job» |
| PRD §13 acceptance matrix | PASS for 1–11, 13, 14 with mocks; 12 BLOCKED (real devices) | `REQUIREMENTS_TRACEABILITY.md` §13 matrix |
| Migrations documented | PASS | §1 item 8, `docs/bixy-07-contracts.md` |
| Encrypted backup + restore drill | PASS locally; production BLOCKED | §3 |
| Live payment adapter (PSP) | BLOCKED | no PSP accepted the business; `LIVE_PAYMENT_ENABLED` refused |
| Live SMS + CAPTCHA before OTP (F-06) | BLOCKED | no SMS vendor; `LIVE_SMS_ENABLED` refused in production; the adapter must forward `SmsMessage.ref` as its idempotency id (outbox is at-least-once) |
| KYC vendor | BLOCKED | Zohal / Finnotech / api.ir candidates only |
| Chat vendor pilot | BLOCKED | Chatwoot path exists, not piloted |
| Publisher / supplier authorisation per product | BLOCKED | only simulated approvals in tests |
| Legal texts (terms, privacy, refund, delivery), retention schedule | BLOCKED | reviewable drafts only |
| Hosting, RPO/RTO, availability targets | BLOCKED | not decided |
| Production launch gate | CLOSED | `GET /api/admin/launch-gate`: adapters, legal, restore drill and vendor rows BLOCKED |

### Unresolved human decisions
PRD-01 (client-voice edits of the protected documents); DECISIONS item 4 (modules scope) and the other unticked
checklist items; KYC thresholds and retention (legal); refund policy («refund to wallet only», «no withdrawal»);
support hours and SLA numbers; vendor choices (PSP, SMS, KYC, chat, hosting) and their contracts; per-game publisher
and supplier approvals; custom staff roles (D-07-1); second approver for KYC threshold changes and a refund amount threshold (D-07-9); RPO/RTO and availability targets; dedicated vault keys.
