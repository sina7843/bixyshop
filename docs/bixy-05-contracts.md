# BIXY-05 contracts: cart, orders, mock payments, fulfilment, refunds, wallet

Mock providers only. Nothing here is evidence that any real payment, delivery or refund may happen. No PSP
(ZarinPal, NextPay or other) has accepted the business model; no real credentials exist; `LIVE_PAYMENT_ENABLED=true`
is refused by config in every environment. Decisions and client-voice conflicts: `DECISIONS.md` rows dated
2026-12-15 (BIXY-05).

## Tables (migration 0009_orders)

| Table | Notes |
| --- | --- |
| `cart_lines` | one row = one package for one game account; quantity 1–10; `fields` = identifiers (checked against the package's order fields on every write and at checkout). bixy_app may DELETE here only |
| `orders` | `number` (identity from 1001, shown as «#1042»), `status` (PRD §4.2 enum), `quote_id` unique (one order per quote), `kyc_evaluation_id` + `required_level` (the gate decision it was paid under), subtotal/fees/tax/total IRR (CHECK total = sum), `quote_snapshot`, `hold_reason` (`payer_mismatch` / `dispute`), `expires_at` (payment deadline = stock hold, or the quote for a KYC-held order), `paid_at`. Partial unique index: one unpaid open order per customer. Trigger: only status, KYC decision, hold, deadline, paid_at may change |
| `order_lines` | the PRD order lines AND the fulfilment jobs (one job per line): copied quote line (unit price, line total, sku price, publication, rule, FX version; never change, trigger), `fields` snapshot, `hold_id`, `status` (`awaiting_payment`, `queued`, `in_progress`, `delivered`, `failed`, `refund_pending`, `refunded`, `cancelled`), `assignee_id`, `attempts`, `last_error`, `eta_at`, `alerted_at` |
| `order_events` | append-only history: `created`, `status`, `line`, `payment.*`, `refund.*`, `incident.*` (staff-only), `risk.*`, `hold.released`; `customer_visible` |
| `payments` | attempts: provider, status (`created`, `pending`, `unknown`, `paid`, `failed`, `expired`), amount IRR, currency, `merchant_ref` unique (`BX<number>-<n>`), `authority` unique, `provider_txn_id` unique, fee, failure reason, correlation id, `verified_at`. Partial unique index: one live (`created`/`pending`/`unknown`) attempt per order |
| `payment_events` | callbacks (unique `(provider, event_id)`), create, verify and reconcile results: also the PRD `reconciliation_events` |
| `deliveries` | one per line (unique `line_id`): kind `code`/`topup`/`manual`, vault `unit_ids`, staff-only `evidence`, `delivered_by` (null = system), `disclosed_at` (codes shown once) |
| `refunds` | line refunds (staff) and late/duplicate payment refunds (system); one open-or-approved per line and per payment (partial unique indexes); method `wallet` |
| `wallet_transactions` | append-only ledger; `balance_after_irr` ≥ 0 (CHECK); `refund_id` unique (credited once); internal `reason` staff-only |
| `notifications` | in-app notifications and the SMS outbox (`sms_sent_at`) |
| `app_settings` | `refund_policy` `{ deliveredRefundable, note }`; `wallet_policy` `{ topupMinIrr, topupMaxIrr }` (default 500,000 IRR, no maximum) |

## Order lifecycle (shared `orders.ts`)

`ORDER_TRANSITIONS` is the only map of allowed moves; `setStatus` updates conditionally on the state read
(race-safe) and writes an event. PAID is reachable only from PAYMENT_PENDING, and nothing before PAID reaches a
fulfilment state. After payment the order state follows its lines (`recompute`), except a dispute keeps DISPUTED
until finance releases it.

## Checkout (customer session; CSRF)

| Route | Notes |
| --- | --- |
| `GET /api/cart`, `POST /api/cart/lines { packageId, quantity, fields }`, `PATCH`/`DELETE /api/cart/lines/:id` | ≤ 20 rows; published, listed, non-demo packages; identifiers checked (`FIELDS_INVALID`) |
| `POST /api/cart/quote` | the BIXY-03 quote of the whole cart (rows of a package add up to one quote line, ≤ 10) |
| `POST /api/orders { quoteId }` | one transaction: `loadValidQuote` → `evaluateCheckout(commit)` → `assertPaymentAllowed` → `holdStock` per line. READY → `PAYMENT_PENDING` with holds; otherwise `KYC_REQUIRED` / `REVIEW_REQUIRED` (no hold, no exposure). Same quote again → the same order (200). Cart ≠ quote → 409 `CONFLICT` `CART_CHANGED`. A new order cancels the customer's other unpaid order (exposure voided, stock released) unless a payment of it is live (409 `PAYMENT_IN_PROGRESS`). `OUT_OF_STOCK` 409 on the last unit |
| `GET /api/orders?page=`, `GET /api/orders/:idOrNumber` | own orders only (404 otherwise); `OrderDto` with lines, payments, refunds, customer-visible events |
| `POST /api/orders/:id/resume` | re-runs the gate on a held order; READY holds stock and opens payment; expired quote → `QUOTE_EXPIRED` |
| `POST /api/orders/:id/cancel` | unpaid only, no live payment |
| `POST /api/orders/:id/lines/:lineNo/code` | buyer only, delivered code line, once (`CODE_ALREADY_SHOWN` 409 after); audited without the code |

Held orders are re-checked automatically after a reviewer approval, a provider approval, a level change and an
exception grant (`recheckHeldOrders`).

## Payments

| Route | Notes |
| --- | --- |
| `POST /api/payments/start { orderId, method? }` | owner; order PAYMENT_PENDING/PAYMENT_FAILED within its deadline (else `QUOTE_EXPIRED`); a held order → `KYC_REQUIRED`/`KYC_REVIEW_REQUIRED`; the stored gate decision must be READY; returns the live attempt if one exists. 201 `{ paymentId, redirectUrl }`. Production: `PAYMENT_UNAVAILABLE` 503 |
| `GET /api/payments/:id`, `POST /api/payments/:id/recheck` | owner; status from the database; recheck verifies with the provider |
| `POST /api/webhooks/payment-provider` | no session. `x-payment-timestamp` (±300 s) + `x-payment-signature` = hex HMAC-SHA256(key, `${ts}.${rawBody}`); body `{ eventId, authority, kind: payment|chargeback, status? }`. Duplicate event → `{ duplicate: true }`. A payment callback is only a hint: the server verifies with the provider |
| `GET /api/payments/mock/:authority`, `POST …/complete { outcome }` | non-production and mock provider only; outcomes `success`, `failed`, `cancel`, `pending`, `unknown` (no callback), `payer_mismatch`, `wrong_amount` |
| `POST /api/admin/payments/:id/reconcile` | `finance` |
| `POST /api/admin/orders/:ref/dispute { reason }` | `finance`; or a signed `chargeback` callback |

Verification (`applyVerification`): provider answer fetched outside the transaction, then the payment row is locked
and re-read (concurrent callbacks/rechecks are inert). `paid` counts only with the same amount, currency `IRR` and
merchant ref (else `failed` + `VERIFY_MISMATCH` incident). Then the order's holds are consumed; if the order is no
longer payable or a hold is gone (expired/released), the money goes back through a system refund request instead
(`payment.late`), nothing is delivered. Reconciliation runs every minute for live attempts older than a minute.

Provider: `PaymentProvider { name, create, verify, callbackKey }`; `MockPaymentProvider` (in-memory bank; mock key
HKDF(SESSION_SECRET, `bixyshop:payment-callback:mock:v1`)); `ZarinpalProvider()` / `NextpayProvider()` are disabled
contracts; production gets a disabled provider.

## Fulfilment (staff + MFA)

| Route | Permission |
| --- | --- |
| `GET /api/admin/queue?tab=queue|mine|followup|done` | `fulfil` (code lines never appear: they are delivered automatically) |
| `POST /api/admin/orders/:ref/rows/:row/claim` | `fulfil`; first claim wins (row locks + conditional update), a `failed` row can be claimed again (retry) |
| `…/done { reference?, note? }` | `fulfil`; assignee (or `assign`); evidence + time stamp; unique delivery per line |
| `…/followup { reason }` | `fulfil`; line `failed`, order FULFILLMENT_FAILED, staff incident event, customer SMS |
| `…/assign { staffId }`, `…/unassign { reason }` | `assign` (D14); target must hold `fulfil` |
| `…/refund { reason }` | `fulfil` or `finance`; refund policy checked |
| `POST /api/admin/orders/:ref/release { note? }` | `verification` for `payer_mismatch`, `finance` for `dispute`; never one's own order |
| `GET /api/admin/fulfillment/staff` | `assign` |

Every fulfilment step checks (`assertFulfilable`): paid state, no hold, and the customer still has the KYC level
the order was paid under (`KYC_REQUIRED` otherwise). A suspended approved supplier pauses manual rows
(`SUPPLIER_PAUSED`). Codes: on payment the held vault rows become the line's delivery (unless held). The sweeper
(every minute, `server.ts`) expires unpaid orders past their deadline (holds released, `voidExposure`), releases
stray holds, raises `incident.overdue` 30 min past a line's ETA (`tab=overdue`) and sends the SMS outbox.

## Refunds and wallet

| Route | Permission |
| --- | --- |
| `GET /api/admin/refunds?status=requested|decided` | `finance` |
| `POST /api/admin/refunds/:id/approve { note? }`, `/reject { reason }` | `finance`, never the requester (`SEPARATION_OF_DUTIES`); a second decision 409; approval of a disputed order 409 `ORDER_DISPUTED` |
| `GET /api/admin/settings/wallet`, `PUT { topupMinIrr, topupMaxIrr }` | read `finance`/`settings`, change `settings` (API only, no screen yet) |
| `GET /api/admin/settings/refund-policy`, `PUT { deliveredRefundable, note }` | read `finance`/`settings`, change `settings` |
| `GET /api/account/wallet` | the customer: balance + history (no internal reason) |
| `GET /api/admin/wallet/transactions` | `finance` |

Approval credits the wallet once (unique refund id, per-customer advisory lock) and marks the line refunded.

## Wallet payment, top-up and disputes (2026-12-22, migration 0012)

One payment row = one attempt: `amount_irr` goes through the provider, `wallet_irr` is the wallet share, and the row
belongs to an order (`order_id`) or to a top-up (`topup_user_id`), never both (CHECK `payments_target`).
`wallet_transactions.payment_id` is unique: a payment debits or credits the wallet at most once.

- `method` on `POST /api/payments/start`: `gateway` | `wallet` | `mixed`. Without it, a live attempt continues; else the
  retry keeps the last attempt's split (never a bigger share). `mixed` with an empty wallet = gateway; `mixed` with
  enough money = wallet.
- `wallet`: stock, debit, PAID and delivery in one transaction (`provider` `wallet`, `amount_irr` 0), no bank; the
  redirect is `/payment/result?payment=`. Too little money: 409 `WALLET_INSUFFICIENT`, nothing changes.
- `mixed`: the share is only written on the attempt. It is taken in the transaction that applies the verified bank
  payment (`settleOrder`), so a failed, expired or unanswered attempt has nothing to give back. A payment that can no
  longer be settled (order expired, stock gone, wallet emptied) refunds the bank part only.
- Another method while an attempt is live: 409 `CONFLICT` `PAYMENT_IN_PROGRESS` (the bank may still answer).
- The KYC gate, the checkout pause and the production lock (`PAYMENT_UNAVAILABLE`) cover the wallet too.
- Top-up: `POST /api/account/wallet/topups { amountIrr }` (whole tomans, within `wallet_policy`) → `{ paymentId,
  redirectUrl }`; `GET /api/account/wallet/topups/:id` and `POST …/recheck` (own top-ups). Same callback, verification
  and reconciliation as an order payment; credited once, only when verified.
- Risk: a top-up paid with someone else's card raises `payer_mismatch`; a charged-back top-up raises `chargeback` and a
  critical finance alert (the balance is not changed automatically). While either flag is open, an order paid with
  wallet money is held (`hold_reason` `wallet_risk`) until `verification` releases it.
- Dispute (client rule: the bank returns the money, the shop does nothing): while an order is DISPUTED, a refund request
  or approval is refused with `ORDER_DISPUTED`; a rejection still works; after `finance` releases the order, refunds
  work again.

## Review fixes (acceptance pass, 2026-12-17)

- Payment grace: `PAYMENT_GRACE_MS` (15 min, `orders/service.ts`). Stock holds live `QUOTE_TTL_SECONDS` + grace;
  the order deadline stays `QUOTE_TTL_SECONDS`. Past the deadline, an order with a live attempt (created, pending,
  unknown) started less than the grace ago is extended to `attempt.createdAt + grace` by the sweeper
  (`payment.grace` event), and `POST /api/payments/start` returns that attempt instead of `QUOTE_EXPIRED`. Helper
  `livePaymentInGrace(tx, orderId, now)`. `sweepOrders().expired` counts closed orders only.
- Code delivery runs one savepoint per line: a vault out of step marks that line `failed` (`lastError`
  `CODE_VAULT_MISMATCH`, `incident.code_delivery_failed` event, `fulfillment.code_failed` audit, follow-up SMS); the
  payment stays `paid` and the line can be refunded.
- `POST /api/orders/:id/lines/:n/code`: 409 `CONFLICT` reason `ORDER_HELD` while the order is DISPUTED or held.
- `…/followup`: an `in_progress` row only by its assignee or `assign` (403 `NOT_ASSIGNEE`).
- Refund approval of a code line that never went out returns its still-reserved vault rows and batch counts to
  sale (`stock.returned` event, `repriceIfCostBased`).
- Wallet balance = sum of `done` rows (`walletBalance`), computed under the per-customer advisory lock; rows are
  stamped with `clock_timestamp()`. Never read "the latest row" as the balance.

## Other contract changes

- New error codes: `PAYMENT_UNAVAILABLE` 503, `CODE_ALREADY_SHOWN` 409.
- `buildApp` option `payments?: PaymentProvider`; `app.payments` decorator.
- `repriceIfCostBased(tx, pkgId, actorUserId: string | null)`; called when a sale empties a batch.
- KYC: reviewer decisions and an automatic provider approval write the D11 «نتیجه احراز» notification (SMS).
- `onResponse` hook: after each non-GET request the SMS outbox is flushed.
- CLI `npm run db:seed:mock-sale -w @bixyshop/api`: fictional game `mock-arcade-test` with a code and a top-up
  package under a SIMULATED approval (refused in production and staging); E2E runs it.
- No new env vars.

## Web

- `src/lib/orders.ts` (API + chip mapping), `src/pages/store/MockGatewayPage.vue` (`/payment/gateway`, no board,
  DESIGN REVIEW NEEDED).
- Real loaders (fixtures off): `/cart`, `/account/orders`, `/account/orders/:id` (+ one-time code, pay, timeline),
  `/account/wallet`, `/payment/result?payment=` (polls), `/admin/orders`, `/admin/orders/:id`, `/admin/queue`,
  `/admin/wallet` (refund decisions). `GamePage` «افزودن به سبد», `CheckoutVerifyPage` «پرداخت».
- Still «not connected» (not built): coupons, manual wallet adjustment (D8), export,
  bulk assign, internal notes, «رمز» reveal (V-04, PRD-01).
