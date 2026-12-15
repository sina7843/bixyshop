# BIXY-04 contracts: KYC policy engine, checkout gate, verification and reviewer flows

Mock providers only. Nothing here is evidence that any purchase, identity check or payment may happen for real.
Thresholds are the owner's settings; no amount in code, tests or docs is an Iranian legal limit.

## Levels (PRD §5.2)

| API level | Meaning | Design name (default, admin-editable) | How it is reached |
| --- | --- | --- | --- |
| 0 | guest | — | not signed in (the gate needs a session) |
| 1 | contact verified | «احرازنشده» | every signed-in customer (SMS OTP) |
| 2 | identity matched | «سطح ۱» | national code + consent + mobile ownership through `VerificationProvider` (`auto`) or staff (`manual`) |
| 3 | enhanced review | «سطح ۲» | staff review only (L2 first) |

The design numbers levels one lower than the PRD. Web: `levelChip(level, request)` in `packages/shared/src/kyc.ts`.

## Tables (migration 0007_kyc)

| Table | Notes |
| --- | --- |
| `kyc_rule_sets` | one immutable policy version: `version`, `levels`, `limits`, `outage` (`manual`/`wait`), `note`. The highest version applies. No version yet = default level names, no thresholds, outage `manual`. |
| `kyc_rules` | immutable rules of a version; `origin` `custom` or `limits` (generated from the limits settings), `key` stable across versions |
| `kyc_profiles` | per customer: `level` (default 1 without a row), `source`, `provider_ref`, national code keyed hash + last 4, `verified_at` |
| `kyc_requests` | `level`, `status` (`provider_pending`, `manual_review`, `changes_requested`, `approved`, `rejected`, `provider_unavailable`), `source` (`provider`, `manual`, `provider_error` = D11 «نتیجه بررسی»), provider result/ref, consent version + time, `evaluation_id`, reason, message, `appeal_of`. One open request per customer (partial unique index), one appeal per request |
| `kyc_identity_vault` | AES-256-GCM national code (AAD = request id), only while the request is open; deleted at every decision (retention minimisation). Only table where `bixy_app` has DELETE |
| `kyc_review_decisions` | append-only reviewer decisions |
| `kyc_evaluations` | immutable gate decision per quote: outcome, levels, full decision (matched rule ids + versions, waived-by, amounts) and the context snapshot |
| `kyc_exposures` | spend the policy counts: one row per quote the order workflow commits (unique `quote_id`); only `voided_at` may change |
| `risk_flags` | open/resolved flags (`chargeback`, `velocity`, `payer_mismatch`, `manual`, `identity_mismatch`, `duplicate_identity`); only resolution columns change |
| `kyc_exceptions` | reviewed, time-limited (≤ 30 days) exceptions per rule key or broad (`null`); only revocation columns change |
| `kyc_provider_events` | callback event ids (replay protection) |
| `packages.kyc_always_required`, `packages.kyc_min_level`, `packages.kyc_high_risk`, `games.kyc_high_risk` | product requirements and risk flags |

Immutability is enforced by `bixy_guard_immutable` triggers; `bixy_app` has no DELETE on any KYC table except the vault.

## Rules (shared `kyc.ts`, zod `kyc-schemas.ts`)

`KycRuleSpec`: `key`, `name`, `enabled`, `priority` (lower first), `scope { gameIds, packageIds }` (empty = every cart;
line conditions look only at lines in scope; amount conditions use the scoped lines' total, rolling/account
totals = whole-account history + the scoped lines), `effectiveFrom/To`, `operator` AND/OR, `conditions` (≤ 10, groups nest
two deep), `requiredLevel` 1–3, `action` `REQUIRE_LEVEL` or `REVIEW` (hold for staff), `mandatory`, `message`.

Conditions: `cart_total`, `line_unit_price` (+`extended`), `sku_always_check`, `sku_high_risk`, `new_customer {days}`,
`rolling_spend {window 24h|7d|30d}`, `rolling_orders {window, count}`, `account_total` (since sign-up, D5),
`risk_flag {kinds}`, `always`, `group`. Amounts are positive IRR integer strings; `op` `gte` or `gt`.

Decision: product requirements first (always-check → at least L2, `kyc_min_level`; mandatory), then every enabled,
effective rule in scope. Required level = max(1, un-waived requirements). Outcome `REVIEW_REQUIRED` if any un-waived
REVIEW rule matched, else `KYC_REQUIRED` if the customer's level is lower, else `READY_FOR_PAYMENT`. Exceptions: a
rule-specific one, else a broad one, waives only non-mandatory rules; never product requirements.

Limits settings → rules `limits.cart.l{k}` (`cart_total > cap_k` → level k+1), `limits.account.l{k}`
(`account_total > cap_k`), `limits.all` (`always` → chosen level); above the L3 cap: `REVIEW`. Caps are whole toman,
a higher level never has a lower cap, `null` = no cap.

## API

Customer (session; CSRF):

| Route | Notes |
| --- | --- |
| `GET /api/kyc/status` | `KycStatusDto`: level, levels, latest request (masked code), `canRequest`, caps for the level + account used, consent text/version, `mock` |
| `POST /api/kyc/start` | `{ level: 2, nationalCode, consent: true, consentVersion, evaluationId? }` or `{ level: 3, consent, consentVersion, note? }`; 5/h per user, 20/h per IP; `INVALID_NATIONAL_CODE` 422, `KYC_LEVEL_NOT_ALLOWED` 409, `KYC_REQUEST_OPEN` 409 |
| `POST /api/kyc/requests/:id/appeal` | `{ message, nationalCode? }` (`nationalCode` required for an L2 appeal, 422 without; sealed in the vault for the reviewer), own rejected request, once (409 after) |
| `POST /api/kyc/gate` | `{ quoteId }` → `loadValidQuote` then `evaluateCheckout` (no commit, no payment); 30/min per user |
| `POST /api/kyc/provider-callback` | no session. Headers `x-kyc-timestamp` (unix s, ±300 s), `x-kyc-signature` = hex HMAC-SHA256(provider key, `${ts}.${rawBody}`); body `{ eventId, providerRef, result }`; duplicate event → `{ duplicate: true }`; non-pending request → `{ ignored: true }`; bad signature/timestamp `CALLBACK_INVALID` 401 |

Staff (staff session + MFA):

| Route | Permission |
| --- | --- |
| `GET /api/admin/kyc/policy` | `settings` or `verification` |
| `POST /api/admin/kyc/policies` `{ baseVersion, note, levels, limits, outage, rules }` (full snapshot; stale base 409) | `settings` |
| `POST /api/admin/kyc/policies/test` `{ rules?, limits?, levels?, lines, customer, at? }` (nothing stored) | `settings` or `verification` |
| `GET /api/admin/verifications?tab=open|changes|done`, `GET /api/admin/verifications/reasons` | `verification` |
| `GET /api/admin/verifications/:id` (full national code only while open; audited `kyc.identity.view`) | `verification` |
| `POST /api/admin/verifications/:id/approve` `{ message? }`, `/request-changes` and `/reject` `{ reasonId, message? }` (row lock: second decision 409; own request `SEPARATION_OF_DUTIES`) | `verification` |
| `GET /api/admin/customers/:id/kyc`, `POST /api/admin/customers/:id/level { level, reason }` (not self) | `verification` |
| `POST /api/admin/kyc/risk-flags`, `POST /api/admin/kyc/risk-flags/:id/resolve` (not own flag) | `verification` |
| `POST /api/admin/kyc/exceptions { userId, ruleKey|null, reason, expiresAt ≤ 30 d }` (not self; mandatory rule → 403 `MANDATORY_RULE`; `ruleKey: null` needs super_admin → 403 `BROAD_EXCEPTION_SUPER_ADMIN`), `/:id/revoke` | `verification` |
| `PATCH /api/admin/kyc/packages/:id { alwaysCheck?, minLevel?, highRisk? }`, `PATCH /api/admin/kyc/games/:id { highRisk }` | `settings` |
| `GET /api/admin/customers` (customers without staff roles, `kycLevel`, `accountTotalIrr`, phone masked unless `fullPhone`) | `view` |

New error codes: `INVALID_NATIONAL_CODE` 422, `KYC_REQUIRED` 409, `KYC_REVIEW_REQUIRED` 409, `KYC_REQUEST_OPEN` 409,
`KYC_LEVEL_NOT_ALLOWED` 409, `CALLBACK_INVALID` 401.

Audit actions: `kyc.policy.publish`, `kyc.request.start|provider_result|approve|request_changes|reject|appeal`,
`kyc.identity.view`, `kyc.level.change`, `kyc.flag.raise|resolve`, `kyc.exception.grant|revoke`, `kyc.package.flags`,
`kyc.game.flags`. Metadata never holds a national code (also redacted by key name).

## Provider (`apps/api/src/modules/kyc/provider.ts`)

`VerificationProvider { name, matchMobile(input, signal), callbackKey(cfg) }`, called with a deadline (8 s;
`callProvider`). `MockVerificationProvider` (non-production): test codes `0000000<d>xc` (valid checksum) script the
result by `d`: 1 match, 2 mismatch, 3 unavailable, 4 manual review, 5 timeout, 6 pending (callback later). Every other
code → manual review: the mock never approves a real-looking identity. Production uses `UnconfiguredProvider`
(always unavailable → outage rule); `LIVE_KYC_ENABLED=true` is refused in production. Zohal, Finnotech, api.ir are
candidates only. The mock callback key is HKDF(SESSION_SECRET, `bixyshop:kyc-callback:mock:v1`).

Outcomes: match → approved (L2) unless the code hash is already verified on another account (→ staff +
`duplicate_identity`; a manual submission or appeal with such a code is flagged at submission, the reviewer's approve
gets 409 `CONFLICT` reason `DUPLICATE_IDENTITY`, and `kyc_profiles_identity_uq` (migration 0008) refuses a second
verified profile with the same hash). After a staff rejection every later L2 request of that customer goes to staff; mismatch → staff + `identity_mismatch`; manual → staff; unavailable/timeout → staff
(`provider_error`) with outage `manual`, or closed `provider_unavailable` with outage `wait`; pending → callback.

## For BIXY-05

- In the order transaction: `loadValidQuote` (BIXY-03) → `evaluateCheckout(tx, userId, quote, { commit: true })` →
  `assertPaymentAllowed(decision)` → `holdStock`. `commit` takes a per-customer advisory lock and records the order's
  exposure (unique per quote), so parallel split orders are counted.
- Void the exposure with `voidExposure(tx, quoteId)` (service.ts; sets `voided_at`, false if already voided) when an
  unpaid order is cancelled or expires. Until BIXY-05 commits exposures, no HTTP route does, so rolling-spend and
  account-total rules see no history in the running app (split-order protection is proven at service level only); paid orders keep it
  (account total since sign-up, D5).
- Hold the order (not the payment provider) on `KYC_REQUIRED` / `KYC_REVIEW_REQUIRED`; resume after the level or an
  exception changes (re-run the gate). Payment events, chargebacks and payer mismatch should raise `risk_flags`.
- SMS on decisions (D11 texts) is not sent yet.
