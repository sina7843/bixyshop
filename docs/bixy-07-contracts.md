# BIXY-07 contracts: admin operations, alerts, emergency switches, launch gate

Mock providers only. Nothing here is evidence of readiness for real-money transactions.

## Schema (migration `0011_ops`)
- `ops_alerts`: operational alerts. `dedupe_key` is unique (one row per event), `kind`, `severity` (`info|warn|critical`),
  `permission` (a §9 permission, or `desk` = `SUPPORT_DESK_ROLES`), `text` (Persian, no PII), `subject_type/id`,
  acknowledgement columns. `bixy_app`: SELECT, INSERT, UPDATE; no DELETE.
- `vendor_onboarding`: the vendor matrix. Check constraint: `approved` needs `approved_by <> proposed_by`, a contract
  reference and an evidence reference. Unique `(kind, name)`. `bixy_app`: no DELETE.
- `notifications` (the SMS outbox) gains `sms_attempts`, `sms_next_at`, `sms_dead_at`, `sms_error` (the error name only).
- `app_settings` key `ops_switches` = `{ referral, loyalty, salePaused, checkoutPaused }` (referral and loyalty are always false).

## Shared (`packages/shared/src/ops.ts`)
`staffInviteBody`, `staffRoleBody` (fixed `STAFF_ROLES` only), `modulesBody` (needs `reason`), `vendorBody`,
`vendorPatchBody`, `VENDOR_KINDS`, `LAUNCH_VENDOR_KINDS`, `reportQuery` (Tehran dates `from`/`to` inclusive or `range`
`today|week|month`, `group` `game|package|batch`, `q`, `page`, `format` `json|csv`). New error code `CHECKOUT_PAUSED` (503).

## API
| Route | Who | Notes |
|---|---|---|
| `GET /api/admin/dashboard?range=` | any staff (MFA) | Sections by role: `sales` (finance, rates, settings), `queue` (fulfil), `kyc` (verification), `tickets` (desk roles), `refunds` + `incidents` (finance), `lowStock` (edit), `providersDown` (settings, finance), `alerts` (open alerts the caller may see), `switches` (all). Money as IRR strings |
| `GET /api/admin/reports/margin` | finance, rates, settings | Rows per game / package / batch: orders, units, revenue, approved refunds, net, expected margin, margin bp, units without a known cost; expected margin = line total − approved refunds − cost (batch rows spread a line's refund over its units). Dates are real calendar days (`z.iso.date()`, else 422). 50 per page (`hasMore`). `format=csv`: aggregates only (no customer, phone, national code, code value or payment reference), UTF-8 BOM, formula-neutralised cells, more than 5000 rows is 422 `TOO_MANY_ROWS` (never a cut file), rate limited 20/h, audited `report.export` |
| `POST /api/admin/ops/alerts/:id/ack` | staff who can see the alert | once; second = 409 `ALREADY_ACKNOWLEDGED`; audited |
| `GET /api/admin/settings/modules` | any staff | switches |
| `PUT /api/admin/settings/modules` | settings | `{ salePaused?, checkoutPaused?, reason }`; referral/loyalty `true` → 409 `RULES_UNDEFINED`; audited before/after with the reason; a new sale pause raises a critical alert |
| `GET /api/admin/staff` | settings | colleagues, roles, `active` / `invited` (TOTP not enrolled) / `blocked`, today's audited actions (Tehran) |
| `POST /api/admin/staff/invitations` | settings | `{ phone, name, role }` → grants the role, returns the one-time `enrollmentCode` (24 h) once; refuses existing staff and blocked users |
| `PATCH /api/admin/staff/:id` | settings | `{ role }` replaces the staff roles; revokes sessions |
| `POST /api/admin/staff/:id/deactivate` | settings | blocks the user, revokes sessions |
| `POST /api/admin/staff/:id/reset-mfa` | settings | clears TOTP, revokes sessions, returns a new enrollment code |
| `GET /api/admin/launch-gate` | settings | `{ gate: { open, items[] }, vendors[] }` |
| `POST /api/admin/vendors`, `PATCH /api/admin/vendors/:id`, `POST /api/admin/vendors/:id/approve` | settings | an edit sends an approved row back to `evaluating` and makes the editor the proposer; approval needs a different person, contract, evidence and an Iran end-to-end test date |
| `GET /api/account/data-export` | the customer | JSON download of their own profile, KYC level (no national code), orders, tickets, wallet; 5/h; audited |
| `POST /api/account/deletion-request` | the customer | opens a ticket for staff (retention is review-required); 2/day; audited |

Staff guards (same as the F-17 CLI): never on yourself (409 `SELF_ACTION`), never the last active super admin (409
`LAST_SUPER_ADMIN`, serialised by the provisioning advisory lock), a customer id is 404.

## Emergency switches
`saleOpen(db, cfg)` (in `modules/ops/service.ts`) is now the `checkoutOpen` of the catalog gate and of `checkPurchasable`:
production env gate AND not `salePaused`, so a sale pause makes every package `CHECKOUT_CLOSED` in the store, quote and
checkout. `assertCheckoutOpen(db)` runs in `createOrder` (new orders only; a replayed checkout still returns its order)
and `POST /api/payments/start`. Callbacks, verification, reconciliation, fulfilment and refunds never pause.

## Alerts and jobs
- `sweepOps(db)` runs every minute in `server.ts` after the order sweep. Dedupe keys: `fx_stale:<series>:<last version>`,
  `low_stock:<package>:<Tehran day>`, `provider:<name>:<status>:<Tehran day>`, `support_backlog:<Tehran day>:<hour>` (≥ 5
  tickets past first response), `overdue:<line>`, `payment_unknown:<payment>` (> 15 min), `sms_dead:<notification>`,
  `sale_paused:<ms>`.
- `raiseOpsAlert(tx, …)` inserts with `ON CONFLICT DO NOTHING`; critical alerts also notify the active staff of the
  permission's roles through the notifications outbox (in-app + SMS). Every new alert is audited `ops.alert`.
- `flushNotifications(db, sms, now)`: claims due rows with `FOR UPDATE SKIP LOCKED` under a 5 min lease, sends,
  marks sent; a failure retries after 1, 2, 4, 8 min (`smsBackoffMs`), the 5th failure is a dead letter
  (`sms_dead_at`) with an alert. At-least-once (a crash between send and commit can repeat one SMS): every attempt passes `SmsMessage.ref` = notification id, which a live adapter must send as the provider idempotency/reference id.

## Config
Production now also refuses `LIVE_SMS_ENABLED` (no SMS adapter, no CAPTCHA/proof-of-work, F-06) and
`PRODUCTION_CHECKOUT_ENABLED` (launch gate closed). Staging already refused every live gate. No new env var.

## Web
`apps/web/src/lib/ops.ts`; `/admin` (DashboardPage), `/admin/settings/staff` (StaffPage), `/admin/settings/modules`
(ModulesPage, with emergency switches, launch gate and vendor matrix in API mode), `/account/profile` (data export,
deletion request), legal drafts (`pages/legal/DraftPage.vue`). `?fixture=design` keeps the boards' data.

## Scripts
`node scripts/db-backup.mjs backup|restore …` (encrypted backup and restore drill, see `docs/RELEASE.md`).
`.github/workflows/ci.yml` (typecheck, tests with PostgreSQL, builds, audit, compose config).
