# BixyShop implementation status
- Foundation: BIXY-01 in progress, not accepted (see "BIXY-01 work in progress" below)
- Current prompt: BIXY-01
- Verified checkpoint: none (no BIXY stage accepted)
- Source requirements: Requirements.md (PRD v0.2)
- External-provider approvals: pending; no live provider integration is authorized

## Design handoff UI layer (owner request, 2026-11-23): in progress, not a BIXY stage
- Where: `apps/web` (Vue 3, Vite, TypeScript, Vue Router). 53 design-system components ported from the handoff's React reference, three layouts (store, customer panel, admin), 36 page files covering the 41 designed screens, a design fixture per screen, the component gallery. See `apps/web/README.md`.
- Scope: UI and sample data only. No API calls, authentication, payment, verification, pricing or fulfilment logic. Nothing here is evidence for a PRD §13 acceptance criterion.
- Checks run on 2026-11-23:
  - `vue-tsc --noEmit`: 0 errors.
  - `vite build`: succeeds; the production bundle contains no fixture data and no gallery route.
  - Design QA (the handoff's kit in the Playwright 1.56.0 Linux image, full Chromium): 254 of 255 variants pass; components 106/106, pages 148/149.
  - Starter guardrail tests 7/7 pass; `tools/validate-package.mjs` passes.
- Failing variant: `s3-checkout-verify-account-cap--mobile-light` (1.02%, limit 1%). Its reference is a 1750px board on a 1800px canvas, so the reference's tab bar sits 38px higher than in a full-height browser shell; content rows align exactly. Needs a designer waiver or a regenerated reference (neither is ours to change).
- Fix wave (2026-11-23): colleague-panel sidebar for colleagues and the queue board; customers pages now need the `edit` permission (least privilege, matches the no-access board); page text uses `--font-sans` (Ravi) like every board root while DS components keep "Bixy Num"; scoped-CSS leaks into DS chip roots removed (cart, contact, order detail, queue, limits); Select `ariaLabel`, exported DS item types, `ticketStatus` export, ChatComposer no longer clears before the parent accepts; 44px coarse-pointer hit areas for header logo, footer links, breadcrumb, segmented control and small Select (`src/styles/ds-touch.css`).
- QA fix F-11 (2026-12-15): one permission model for customer data, `canOnCustomer` in `packages/shared/src/rbac.ts`, used by the server (`adminPhone`) and the web (`canCustomer`, the customers route and nav item). Viewing customers needs `view` (was `edit`), wallet actions `finance`, level and verification actions `verification`. The former `customers` permission is gone; it maps to `fullPhone` = finance or verification (same three roles as before). `IMPLEMENTATION_DECISIONS.md` is unchanged.
- A QA pass tolerates 1% pixel difference. Passing screens have not all been compared by eye, and small real differences are known to remain under that tolerance.
- Not done: the handoff's manual checklist (`qa/checklist.csv`: hover and focus states, keyboard path, empty, loading and error states, the eight acceptance scenarios), real-device checks, the mobile menu and search, the games directory page, legal pages. Page agents reported 58 component or layout issues (the main ones are fixed) and 160 open behaviour questions; the questions are not triaged yet. The fonts-ready re-scroll of the pill tabs lives in AccountLayout and belongs in ds/Tabs.vue.

## BIXY-01 work in progress (2026-11-29): not accepted
- Built: npm workspaces (`apps/api`, `packages/shared`); Fastify API with config validation, redacted logging, error format, health; PostgreSQL 16 + Drizzle schema and first migration; sessions, CSRF, DB rate limiter, audit writer; customer OTP sign-in with mock SMS and pin-protected dev inbox; staff RBAC, TOTP MFA, admin provisioning CLI; web connected to the API (login, profile, guards, MFA page, legal placeholders); Dockerfiles, `compose.yaml`, `compose.dev.yml`, `docs/RUNNING.md`; Coolify deployment (`docker-compose.coolify.yaml`, `docs/DEPLOY-COOLIFY.md`) with a new `staging` mode.
- Checks run 2026-11-29: typecheck of all three workspaces clean; tests 122 pass (api 74, web 8, shared 40) against a real PostgreSQL test container; the Coolify compose was built and run locally (all services healthy, migrations, health, OTP sign-in through nginx, throttle, inbox pin, admin guard, provisioning).
- Missing before acceptance: integration tests for customer OTP sign-in (the agent building it stopped before writing them), Playwright E2E smoke, the RTL/accessibility check, a full design-QA rerun after the web changes, and the one independent security review. The orchestrated run was interrupted when the previous session ended.

## BIXY-01 review fixes (2026-11-30): not yet accepted
- Independent review verdict was NEEDS CHANGES (one blocker). Fixed:
  - Staff TOTP throttle was check-then-act: concurrent `POST /api/auth/mfa/verify` requests all passed the read. Every attempt is now counted atomically before the code is checked and refunded on success (`refundRateLimit`), so only failures spend the 5 per 15 min budget.
  - A passing TOTP code (enroll confirm or verify) now rotates the session: the pre-MFA id is revoked, new `bx_sid`/`bx_csrf` cookies are set and the response carries the new `csrfToken`.
  - Dev inbox PIN: wrong PINs are audited (`dev_inbox.pin.failure`) and limited to 10 per IP per hour (counted before the compare, refunded on success); `docs/DEPLOY-COOLIFY.md` says to enroll TOTP right after provisioning.
  - Lockout audits (`auth.rate_limited`) are written once per window (first rejection), not per rejected request.
  - Query errors are logged as SQL text plus pg code/message (`loggableError`); `err.params`/`err.detail` are in the pino redact paths. Drizzle puts bound params into the error message, which redact paths cannot reach.
  - X-Forwarded-For trust: warnings next to the compose `ports:` line and in `docs/RUNNING.md` (keep the web port loopback-only unless a proxy overwrites XFF). Code unchanged: `TRUST_PROXY` stays a boolean.
- Checks run 2026-11-30: typecheck of all three workspaces clean; tests 126 pass (api 78, web 8, shared 40) against the PostgreSQL test container, including new tests for 20 parallel wrong TOTP codes (exactly 5 × 401, 15 × 429, one lockout audit), successes not spending the budget, session rotation on MFA, the dev inbox PIN throttle under parallel requests, and logs without query params; `npm run test:e2e` 5/5 pass (smoke and axe); web build succeeds; design QA for s3-login, s4-account-profile, s4-home: 13/13 variants pass (report `.design-work/qa/b01-fix`); `docker compose config --quiet` passes.
- Fresh compose start demonstrated 2026-11-30 (no prior `bixyshop_db-data` volume): `docker compose up -d --build` → db healthy, migrate exited 0, api healthy, web healthy; through nginx on 127.0.0.1:8180: `/api/health` ok (db ok, mock-sms), `/` 200, anonymous `/api/admin/me` 401, dev inbox 404 (off by default); `docker compose exec -T api npm run admin:provision -- --phone 09121234567 --name …` created a super_admin (masked phone printed). Stopped with `docker compose down` (volume kept).

