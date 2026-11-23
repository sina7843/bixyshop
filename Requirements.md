# BixyShop — Product Requirements Document (PRD)

**Version:** 0.2 (additional recommendations section)  
**Date:** 2026-11-23  
**Market:** Iran  
**Primary language:** Persian (fa-IR), right-to-left (RTL)  
**Status:** Draft — business, legal, and integration decisions pending

> **Purpose:** Build a secure, Persian-first online store for legitimate game credits, prepaid codes, and other in-game currency products. BixyShop must support multiple procurement/pricing models, risk-based identity verification, Iranian payments, reliable digital delivery, and integrated live chat plus support tickets.
>
> **Legal/commercial gate:** Listing a game currency is conditional on confirming that its publisher, distributor, supplier, and payment provider permit the specific resale/fulfillment method in the intended market. This document is a product specification, **not** a statement that every game's currency can legally or contractually be resold in Iran.

## 1. Objectives and scope

### 1.1 Business objectives

1. Sell approved in-game currencies, digital vouchers, and prepaid products with clear denominations, regions, platform restrictions, and delivery methods.
2. Allow customers to place and track orders with predictable prices and transparent delivery timelines.
3. Make a single daily USD→IRR rate change recalculate all **FX-linked** prices safely, while allowing **bulk-discount** items to use real supplier acquisition costs and distinct margins.
4. Require identity checks only when applicable, using configurable rules that consider order total, single-item value, product flags, and cumulative purchase activity.
5. Give customers immediate FAQs and human help, with live chat, persistent tickets, admin alerts, and order-linked conversations.
6. Provide an operational admin panel for catalog, stock, suppliers, risk, fulfillment, pricing, and reporting.

### 1.2 Initial assumptions

- Payments and customer-facing totals are denominated in **Iranian rial (IRR)**. The UI may display **toman** when explicitly labeled; `1 toman = 10 IRR`. The exact units accepted by each payment provider must be configured and tested.
- USD is an *internal cost/pricing reference*, not a customer payment method.
- Most customers use Iranian mobile numbers. Iranian national ID verification is available where an approved provider allows it; offer a reviewed alternative process for other eligible customers.
- Manual fulfillment is supported on day one; automated supplier fulfillment can be added per supplier and per product.
- No game-account passwords, email OTPs, or recovery codes are requested or stored as an ordinary fulfillment method.

### 1.3 Out of scope for first release

- Marketplace with third-party merchants listing products on the storefront.
- Customer-to-customer sale of accounts, currency, or items.
- Cryptocurrency or cross-border payment processing.
- Native Android/iOS customer apps.
- Fully autonomous AI decisions about KYC refusal, refund denial, or irreversible fulfillment.

## 2. Roles and permissions

| Role | Key permissions |
| --- | --- |
| Guest | Browse catalog, product information, FAQ, general support |
| Customer | Sign in, buy, verify identity when required, see own orders and tickets |
| Support agent | View assigned tickets/chats and permitted order status; reply, escalate; no raw national ID or pricing changes |
| Fulfillment operator | View paid/approved orders and minimal fulfillment identifiers; deliver, record evidence, report issues |
| Catalog manager | Manage game catalog, product details, product flags, and permitted inventory changes |
| Pricing manager | Propose/edit exchange rate and price formulas within policy; see price simulations and margins |
| Risk/KYC reviewer | Review flagged orders, verification results, appeals and exceptions; access sensitive information only as necessary |
| Finance admin | Reconcile payments, initiate approved refunds, review supplier costs and financial reports |
| Super admin | User roles, provider credentials, critical policy changes, audit logs, emergency settings |

**Requirement RBAC-01:** Enforce permissions on the server for every action, not only by hiding UI controls. Separate duties for high-impact actions; optionally require a second approver for exceptionally large refunds, margin-breaking changes, and KYC overrides.

## 3. Customer storefront

### 3.1 Pages

- Home, search, games directory, game detail, SKU/denomination detail, cart and checkout.
- Sign-in / sign-up with SMS OTP, account settings, KYC center, orders, order detail/tracking.
- Help center/FAQ, persistent support ticket list/detail, live chat widget, contact/support hours.
- About, delivery policy, refund policy, privacy notice, terms, risk disclosures, and publisher/region restrictions.
- Responsive mobile-first layouts with Persian RTL, Persian digits optional, and accessible English game names.

### 3.2 Catalog and products

- Each game has title, logo/artwork permissions, publisher, supported platform(s), region/server, category and delivery notes.
- Each SKU specifies currency type (e.g. RP, VP, UC), denomination, game/platform/region, supplier, estimated fulfillment time, sale status, and available inventory or supplier availability.
- Fulfillment types: **redeemable code**, **approved player-ID top-up**, or **manual approved delivery**; only enable methods that comply with the publisher and supplier terms.
- Collect only identifiers needed by that method (e.g. player ID and server). Validate formats, but confirm the player identity where supported before completing a delivery.
- Show clearly whether a purchase is instant, delayed, code-based, region-locked, non-refundable after successful redemption, or subject to verification.
- Never represent a listing as publisher-authorized without substantiation.

### 3.3 Cart and checkout

- Quantity, subtotal, approved discounts, taxes/fees if applicable, total, expected delivery time, and explicit unit displayed.
- Validate current price, active SKU, stock, per-customer limits, region compatibility, and risk policies on the **server** before payment.
- Freeze a signed/immutable **checkout price quote** for a configurable short period (e.g. 10–15 minutes), including FX rate version, SKU prices, discounts, fees, and expiry.
- Once payment succeeds, preserve the agreed order-line prices forever, even if the daily FX rate changes.
- If quote expires before payment, request customer confirmation of the new quote.
- Offer guest browsing but require a verified contact method for ordering and fulfillment support.
- Send confirmation and status changes via SMS and account notifications; never depend on a single messaging channel.

## 4. Payment and order management

### 4.1 Iranian payment integration

- Build a `PaymentProvider` abstraction; integrate an approved domestic payment gateway/PSP or payment facilitator.
- Evaluate **ZarinPal** and **NextPay**, subject to underwriting and explicit acceptance of game-currency/digital-goods business models. Do not treat their existence or API documentation as approval of BixyShop's products.
- Use server-side payment creation, signed/validated return handling, **server-to-server transaction verification**, idempotent callbacks, and reconciliation jobs. A browser's success URL alone is not proof of payment.
- Record provider transaction ID, merchant order ID, IRR amount, status, verified timestamp, fee where known, and correlation ID.
- Handle duplicate callbacks, delayed settlement, failed payments, timeouts, and manual reconciliation.
- Refund only through approved, traceable channels and with auditable authorization.
- Verify merchant prerequisites, applicable e-commerce registration/trust requirements, tax and invoicing obligations, and payment-provider category restrictions before production.

### 4.2 Order lifecycle

`DRAFT → QUOTED → [KYC_REQUIRED / REVIEW_REQUIRED] → PAYMENT_PENDING → PAID → FULFILLMENT_PENDING → FULFILLING → DELIVERED → COMPLETED`

Possible side/terminal outcomes: `PAYMENT_FAILED`, `QUOTE_EXPIRED`, `CANCELLED`, `FULFILLMENT_FAILED`, `REFUND_PENDING`, `REFUNDED`, `DISPUTED`.

- **Recommended default:** Complete mandatory KYC **before collecting payment**; if a provider forces a different flow, clearly disclose pending verification and implement timely reversal/refund handling.
- Capture provider payment verification before marking the order paid; reserve scarce stock atomically where possible.
- Delivery transitions require fulfillment evidence (redacted supplier response, code assignment, transaction reference, or operator confirmation) and time stamp.
- Deliver codes only to the purchaser's authenticated account; avoid exposing full codes in support logs, emails, or analytics.
- Automatically release expired reservations and reconcile paid-but-not-delivered orders.
- Disputes and chargebacks pause risky related fulfillment and alert staff for manual review; do not assume digital goods are exempt from customer protection rules.

## 5. Identity verification (KYC) and fraud controls

### 5.1 Design principle

KYC is a **versioned, configurable policy engine**, not one universal fixed limit. Thresholds in this document are **examples, not claims about legal minimums in Iran**. Before release, local counsel and payment partners must approve when verification is compulsory, which data may be collected, retention periods, and customer recourse.

### 5.2 Verification levels

| Level | Indicative evidence | Usage |
| --- | --- | --- |
| `L0` — unverified | None | Browse only |
| `L1` — contact verified | Iranian phone number + SMS OTP | Normal account use / low-risk purchases if policy allows |
| `L2` — identity matched | National ID number + consent + mobile ownership match (Shahkar-style service), with any further permitted attributes | Orders selected by amount or product rule |
| `L3` — enhanced/manual review | Additional permitted documentary review, payer checks, or video/liveness via approved provider if justified | Large, unusual, or high-risk orders |

Store level, decision, provider reference and verification date. Avoid storing identity document images or full national ID in normal application logs. The exact evidence accepted at each level is configurable and subject to applicable rules.

### 5.3 KYC rule engine

Admin can create rules with `rule_id`, enabled flag, scope, priority, effective dates, **AND/OR conditions**, required KYC level, action, and explanatory message. Supported conditions:

- **Order total:** e.g. `cart_total_irr >= A`.
- **One expensive item:** e.g. `any_line_unit_price_irr >= B`; configurable choice to also check extended line amount.
- **Product/category:** `sku.kyc_always_required`, a game risk flag, or `sku.minimum_kyc_level`.
- **Combination rule:** e.g. *all* of `total >= A`, `contains_high_risk_sku`, and `new_customer` must be true.
- **Cumulative spend/velocity:** total orders/payments over rolling 24 hours / 7 days / 30 days, including linked attempts where justified.
- **Risk events:** chargeback history, abnormal retry/velocity, suspicious payer mismatch, or manually flagged order.

**Default rule combination:** All **enabled** rules are evaluated; a rule can match any or all of its conditions; the final required level is the **highest** triggered level. Explicit always-verify or legal/PSP rules must not be overridden by a general exemption. Add an audited exception/appeal process rather than disabling mandatory checks.

**Illustrative pseudocode:**

```text
context = snapshot(order, customer, purchase_history, risk_signals)
matched_rules = enabled_rules.filter(rule => evaluate(rule.conditions, rule.operator, context))
required_level = max([baseline_level] + matched_rules.required_levels)
if manual_review_rule_matched: state = REVIEW_REQUIRED
else if customer.verified_level < required_level: state = KYC_REQUIRED
else: state = READY_FOR_PAYMENT
save matched_rule_ids, versions, evaluated_amounts, outcome
```

**Example test cases (using admin-configured A/B, not legal limits):**

| Scenario | Trigger | Expected |
| --- | --- | --- |
| Small ordinary purchase | No rule matched | Only baseline check |
| Total exceeds A across multiple inexpensive items | Order-total rule | L2 or configured level |
| One SKU unit price exceeds B despite cart otherwise being small | Single-item rule | Configured check |
| Special currency flagged `kyc_always_required` | Product rule | Check regardless of price |
| Policy requiring `total >= A AND flagged_product` | Compound rule | Check only when both conditions are true |
| Multiple split orders together cross velocity threshold | Rolling-spend rule | Check/hold subsequent order |
| Two rules trigger at once | Highest level wins | No accidental downgrade |

### 5.4 Iran-specific verification

- Support Iranian national code (`کد ملی`) input and validation, Iranian mobiles (including `09...` / `+98...` normalization), SMS OTP, and Persian/Latin digits.
- Prefer an approved **Shahkar-style mobile ↔ national-ID ownership check** for L2 where permitted; potential API providers to assess include **Finnotech**, **api.ir**, or a provider already integrated with a licensed payment partner.
- If needed and permitted, compare payment-card/account ownership with verified customer identity using an eligible provider (never ask users for CVV2, card PIN, or one-time banking passwords).
- Provide separate, documented handling for identity mismatches, service unavailability, customers without a compatible Iranian ID, name/phone ownership changes, and appeals.
- Obtain purpose-specific consent where required, display privacy/retention details, use encrypted transmissions and restricted access, redact logs, and configure retention/deletion per lawful obligations.
- Keep KYC provider implementation behind a `VerificationProvider` interface to replace vendors without redesigning checkout.
- **Fail closed** for mandatory verification when a provider is unavailable: keep order pending and allow a staffed alternative; do not silently bypass the rule.

### 5.5 Risk and abuse controls

- Rate-limit OTP sends, code attempts, login, KYC requests, coupon redemption, and checkouts.
- Detect duplicate identity usage where allowed, suspicious repeat purchases, unusual IP/device changes, high-volume cancellations, and payment/order mismatch.
- Flag repeat orders by spending windows; do not reset exposure simply because the customer creates multiple carts.
- Use human review and appeal for serious fraud decisions. Retain an audit of who approved/denied and why.

## 6. Dynamic pricing engine (key differentiator)

### 6.1 Requirements

Support the following **per-SKU pricing modes**:

1. **`FX_BASED`** — retail price tied to a reference USD denomination and an administrator-maintained USD→IRR rate.
2. **`BULK_COST`** — price derived from the **actual discounted acquisition cost** of inventory units or batches, *not* nominal face value.
3. **`FIXED_IRR`** — manually assigned fixed IRR sale price for promotions or locally sourced inventory.
4. **`CUSTOM_FORMULA`** — admin-selected safe formula template with configurable parameters; no arbitrary code execution.

A game may choose a **default mode/formula** with per-SKU overrides. Support minimum/maximum prices, margin floors, rounding, scheduled promotions, and optional temporary manual override.

### 6.2 Daily USD→IRR rate

- Admin panel includes a prominent **USD→IRR daily rate** entry (never an unlabeled “dollar price” field).
- Each update records exact value, unit, operator, reason/source, timestamp, and immutable version number.
- Price engine recalculates all impacted published SKU display prices; clear caches / search index and show reprice job status.
- Provide **preview before publish**: previous vs new prices, % changes, SKUs below margin floor, and large price movements.
- Allow staged or scheduled publication. Optionally require approval for rate changes beyond a configurable percentage.
- A stale-rate banner and optionally auto-pause checkout for affected SKUs if the rate has not been reviewed for a configurable period.
- Never retroactively change paid order amounts or unexpired confirmed quotes.

### 6.3 Example pricing formulas

Use explicit **integer IRR outputs**, decimal arithmetic for intermediate steps, and a configurable rounding increment. Percent fees and margin assumptions must be documented in each formula.

**A. FX-based item (straight markup):**

```text
base_cost_irr = reference_usd_price * current_usd_irr_rate
raw_price_irr = base_cost_irr * (1 + markup_pct) + fixed_fee_irr
price_irr = round_up_to_increment(raw_price_irr, rounding_increment_irr)
```

**B. Bulk-discount inventory:**

Illustration: supplier provides inventory with **$100 nominal value for $80 procurement cost**. The per-unit acquisition cost should be based on the actual units delivered: `unit_cost_usd = 80 / purchased_units`, not `100 / purchased_units`. Retail prices can therefore be below those of competitors who pay face value while preserving a chosen margin.

```text
unit_landed_cost_irr = weighted_average_acquisition_cost_usd_per_unit * usd_irr_rate
                       + allocated_supplier_and_fulfillment_cost_irr
unit_selling_price_irr = round_up_to_increment(
    unit_landed_cost_irr / (1 - target_gross_margin_pct - variable_payment_fee_pct)
    + fixed_fee_irr,
    rounding_increment_irr
)
sku_price_irr = unit_selling_price_irr * sku_units
```

**C. Fixed amount:**

```text
price_irr = admin_fixed_sale_price_irr
```

**Important:** `markup_pct` is a percentage *of cost*, while `target_gross_margin_pct` is a percentage *of sales price*. They are not interchangeable. Guard against a divisor less than or equal to zero, missing costs, zero inventory, and prices below policy minima.

### 6.4 Pricing examples and behavior

- FX-based SKU: USD reference = `$10`; admin rate = `R` IRR per USD; with 10% markup and no fee, price before rounding = `10 × R × 1.10` IRR.
- Bulk SKU: $100 face-value batch purchased for $80; calculate true cost per delivered coin/code, then add configured margin and fees. Display the customer price only in IRR/toman; the procurement discount is internal.
- If admin changes `R`, only SKUs whose formula depends on `R` reprice. Fixed IRR SKUs remain unchanged.
- Unit cost can be USD or IRR. IRR-denominated inventory cost should **not** be multiplied by the USD rate.

### 6.5 Pricing administration and safety

- Per-game formula profile and per-SKU configuration: reference USD amount, cost basis, supplier fees, procurement batch, markup/margin, platform fees, fixed overhead, rounding increment, min/max price and override expiry.
- Supplier purchase records: purchase date, currency, total cost, units, available units, currency rate at cost recognition, supplier invoice/reference, refund/replacement status.
- For changing procurement costs, select and consistently apply **weighted-average cost** for default price calculations; track actual delivered batch/lot for profit reporting. Consider FIFO costing as a later option.
- List the resulting margin estimate and warn/block sale below configurable floor unless authorized override.
- Support promotion codes only after floor-price checks; report impact on net profit.
- Keep **pricing formula versions and price history**, allowing reconstruction of every quoted and paid price.
- Admins can bulk preview, simulate rate changes, and roll back a published configuration through a new audit version.

## 7. Inventory, suppliers, and fulfillment

- Products can be `STOCKED_CODES`, `SUPPLIER_ON_DEMAND`, or `MANUAL_FULFILLMENT`.
- Stored codes/keys encrypted at rest; show a code only once to the entitled customer where practical; record redemption/delivery event.
- Maintain acquisition batches with unit quantity, supplier, actual cost, region, expiry (if any), remaining quantity, and reserved quantity.
- Prevent overselling using atomic reservations and idempotent fulfillment jobs.
- If supplier API exists, use isolated connector with retry, provider rate limits, deduplication, signed webhooks (where available), and manual fallback.
- Admin order queue filters: awaiting KYC, paid/unfulfilled, supplier pending, failed, disputed, refund required.
- Support manual operator delivery with order-linked notes and restricted evidence attachments.
- Track fulfillment time and exceptions; automatically open or escalate tickets for overdue orders.

## 8. Chatbot, live support, and tickets

### 8.1 Customer experience

- Persistent support widget on storefront; logged-in users are identified to support without exposing secrets.
- Bot can answer curated FAQs (pricing process, delivery ETA, region, verification steps, refund policy) and, through a **read-only authorized backend endpoint**, check the requesting user's order status.
- Customers can choose **“Talk to an agent”** or **“Open a ticket”** at any time; never trap them in bot-only flows.
- When agents are online, route to live chat. When offline, preserve a ticket with tracking number and expected response window.
- Ticket categories: order not delivered, wrong player ID, payment problem, KYC help, code redemption problem, refund request, other.
- Let customers attach screenshots, view status/history, respond, and reopen a recently resolved issue; malware-scan and limit attachments.
- Link support records to customer/order, including ticket priority, assignee, internal notes, tags, timestamps, and status.

### 8.2 Admin notification and escalation

- Notify assigned staff **immediately** of new human-handoff chats, high-priority tickets, payment/fulfillment incidents, and overdue replies.
- Notification channels: admin dashboard + browser/mobile push where reliable + email/SMS fallback via locally reachable providers. Telegram/Bale integrations may be optional, not the only channel.
- Support acknowledgement, assignment, reassignment, on-call hours, SLA clocks, and escalation after configurable delays.
- Avoid duplicate alerts for the same event; maintain delivery/acknowledgement audit trail.
- Customer service must still work if the chatbot AI or third-party chat service is down (e.g. local ticket form).

### 8.3 Third-party options to evaluate

| Option | Practical fit | Strengths relevant to BixyShop | Validation needed before selection |
| --- | --- | --- | --- |
| **Chatwoot (self-hosted)** | **Recommended for control and integration** | Website chat, shared inbox, agent assignment, automation, APIs/webhooks, mobile agent app; keep deployment under BixyShop's operational control | Server operations, persistence, backups, push/notification availability inside Iran, integrations with native ticket system |
| **Rayachat (`rayachat.net`)** | **Promising Iranian bot-first candidate** | Persian support, website AI assistant, human handoff, API, signed webhooks, order-context integration potential | SLA, local availability, data processing/retention, package price and whether full ticket lifecycle meets requirements |
| **Goftino (`goftino.com`)** | Fast localized live chat | Iranian-facing website chat, multiple support agents, automated messages, widget customization | Native ticket management, automation/API access at selected plan, notification channels, export and data terms |
| **Raychat (`raychat.io` / help.raychat.io)** | Localized operator-chat alternative | Persian agent chat/dashboard and integrations documented in help center | Current service availability, developer APIs, bot/ticket feature maturity, plans and support response |
| **Dedicated ticket app (optional later)** | If formal helpdesk becomes complex | A separate self-hosted ticket backend can add stronger SLA/reporting workflows | Maintenance and identity integration cost; avoid a second inbox in MVP if possible |

**Recommended MVP architecture:** Implement **BixyShop-owned `SupportTicket` records** (ID, status, order ID, user ID, assignee, SLA, messages) plus either **self-hosted Chatwoot** for live conversation/handoff or an approved local provider. Link conversations to tickets through a provider-agnostic `SupportAdapter`. Chat conversations do not replace durable BixyShop tickets.

**Provider selection criteria:** Iran accessibility and payment compatibility; Persian/RTL quality; data residency; ticket persistence/export; API/webhooks; spam controls; mobile notifications; live agent handoff; service-level support; price; disaster recovery. Run a real vendor pilot before commitment.

### 8.4 Bot security and scope

- AI responses are grounded in approved help content; order details are returned only after server authorization of the requestor.
- Bot cannot approve KYC, issue refunds, alter prices, read full ID numbers, or create fulfillment actions without authorized staff workflows.
- Escalate low-confidence questions, account-security issues, policy disputes, and angry/urgent requests to people.
- Log bot-to-agent handoff reason and evaluate hallucination, resolution and escalation rates.

## 9. Admin dashboard

| Area | Required controls / insight |
| --- | --- |
| Overview | Revenue, pending orders, gross margin estimate, verification queue, unresolved tickets, supplier incidents |
| Catalog | Games, denominations, regions, platform rules, availability, SEO text, publisher/supplier approval status |
| Pricing | USD→IRR editor, formula profiles, bulk-cost batches, price preview/simulator, publish/rollback history |
| KYC policy | Thresholds, per-SKU flags, AND/OR rule builder, rule tests, review queue, provider configuration, audit |
| Orders | Search/filter, payment proof verification state, delivery queue, incident/refund workflow |
| Inventory | Code vault, supplier records, stock adjustments, low-stock alerts, batch cost |
| Support | Assigned tickets, conversations, canned replies, SLA alerts, admin notification settings |
| Users & RBAC | Customer list, statuses, role assignments, staff 2FA, abuse controls |
| Payments & reports | Reconciliation, fee tracking, paid sales, refunds, margin by game/SKU/batch |
| Settings | SMS provider, payment provider, allowed regions, local timezone, tax/receipt policy, secrets management |

## 10. Reference data model

Core entities (relational database suggested):

- `users`, `user_roles`, `customer_profiles`, `sessions`
- `games`, `products`/`skus`, `product_fulfillment_fields`, `publisher_policy_reviews`
- `suppliers`, `supplier_purchase_batches`, `inventory_units`, `inventory_reservations`
- `exchange_rates`, `pricing_profiles`, `pricing_rules`, `price_publications`, `sku_prices`, `price_quotes`
- `carts`, `orders`, `order_lines`, `order_events`, `fulfillment_jobs`, `deliveries`
- `payments`, `payment_events`, `refunds`, `reconciliation_events`
- `kyc_rule_sets`, `kyc_rules`, `kyc_evaluations`, `verification_requests`, `verification_results`, `risk_flags`, `review_decisions`
- `support_tickets`, `ticket_messages`, `chat_provider_links`, `notifications`, `notification_deliveries`
- `audit_events`, `admin_approvals`, `feature_flags`, `integration_health`

**Money invariant:** store IRR amounts as signed 64-bit integers (or larger if needed) with explicit currency codes; use high-precision decimals for exchange rates and intermediate arithmetic. Never use binary floating-point for payment totals. Every order line stores snapshot price and pricing publication reference.

**Personal data:** separate sensitive identity material from general user records, encrypt as required, restrict reads, and use tokenized/provider references when feasible.

## 11. Example integration/API contracts

- `GET /api/games`, `GET /api/products?game=...`, `GET /api/products/{id}`
- `POST /api/auth/otp/request`, `POST /api/auth/otp/verify`
- `POST /api/checkout/quote`, `POST /api/orders`, `GET /api/orders/{id}`
- `POST /api/kyc/start`, `GET /api/kyc/status`, `POST /api/kyc/provider-callback`
- `POST /api/payments/start`, `POST /api/webhooks/payment-provider` (verified and idempotent)
- `GET /api/support/tickets`, `POST /api/support/tickets`, `POST /api/support/tickets/{id}/messages`
- `POST /api/webhooks/support-provider` (signature/replay checked)
- `POST /api/admin/exchange-rates/preview`, `POST /api/admin/exchange-rates/publish`
- `POST /api/admin/pricing/simulate`, `POST /api/admin/kyc/policies/test`

Admin endpoints require scoped authorization, CSRF protection where applicable, rate limits, audit logs, and staff 2FA. Provider secrets stay server-side.

## 12. Security, privacy, localization, and reliability

- HTTPS everywhere; secure session cookies; robust OTP abuse limits; admin MFA; encrypted secrets/backups; least-privilege staff access.
- OWASP-style input validation and common web security controls, dependency patching, automated security scanning, penetration testing before launch.
- Validate webhook signatures or equivalent provider-verified proofs; use event IDs for idempotence and replay prevention.
- Maintain a full audit log of exchange-rate changes, pricing, KYC decisions, refund approvals, manual deliveries, and privileged access.
- KYC documents and national ID data must **not** appear in analytics tools, customer chat transcripts, error trackers, or public object storage.
- Persian-first RTL interface, Tehran timezone, accessible calendar display (Jalali in UI where useful; UTC/Gregorian internally), Persian and Latin digit input, phone normalization, IRR/toman label clarity.
- Test mobile UX on lower-bandwidth connections and ensure key workflows work even when international services are unreachable from Iran.
- Background queues for repricing, SMS notifications, provider callbacks, and fulfillment; retries and dead-letter queues.
- Encrypted backups with tested restore procedure; monitoring for payment callback failures, KYC downtime, stock oversell, support backlog and margin violations.
- Define and validate production targets: availability, response-time percentiles, RPO/RTO, support SLA, and peak order volume **before development sign-off**.
- Establish a privacy notice, retention/deletion schedule, breach response plan, and incident contacts, validated under applicable local requirements.

## 13. Acceptance criteria (MVP)

1. **Exchange rate:** A pricing admin changes the USD→IRR rate and previews impacted SKUs. On publication, every `FX_BASED` product updates with exact formula/rounding; `FIXED_IRR` SKUs do not; paid orders and valid quotes do not change.
2. **Bulk discount:** A supplier lot acquired below face value uses actual discounted per-unit acquisition cost, not face value, and shows the correct expected margin.
3. **Formula controls:** Invalid divisor/negative/zero/currency-unit mismatches cannot publish a price; floor-margin violations block or require logged approval.
4. **KYC by total:** A cart crossing threshold A reaches `KYC_REQUIRED` before payment.
5. **KYC by item:** One line with a sufficiently expensive SKU triggers its configured level even if other rules would not.
6. **KYC by combination:** An AND rule only triggers when all specified conditions match; an OR rule triggers when at least one matches; strongest applicable level wins.
7. **KYC failure:** Provider failure holds mandatory-verification orders safely and offers staff review; checkout does not silently skip the check.
8. **No duplicate charge/order:** Replaying payment callbacks never creates duplicate paid orders or duplicate deliveries.
9. **Support:** Customer can open a persistent ticket, connect to an agent when available, see ticket status, and receive a reply after signing back in.
10. **Notifications:** Opening a priority ticket or requesting live handoff produces a deduplicated admin notification and escalates if SLA is missed.
11. **Fulfillment:** An order cannot be marked delivered before verified payment and required KYC; stock cannot be delivered twice.
12. **Iranian usability:** Persian RTL, SMS OTP, and IRR/toman labeling pass real-device testing; no critical path requires an untested overseas-only service.
13. **Audit:** An auditor can reconstruct who changed KYC policy/FX rate, what configuration applied at checkout, payment verification, and who delivered/refunded the item.
14. **Product compliance gate:** A SKU cannot be published until a responsible administrator documents the permitted supply/delivery method and payment-category acceptance.

## 14. Suggested implementation approach

### Phase 0 — validate dependencies (must happen before selling)

- Confirm registered business/payment gateway requirements and exact treatment of digital game currency in Iran with local legal/payment advisors.
- Validate each game's publisher restrictions, regional eligibility, and approved reseller/supplier path; stop unsupported products.
- Choose KYC provider(s), support provider, SMS vendor, hosting location, and secure code-delivery strategy after real integration tests.

### Phase 1 — minimum viable storefront

- Persian-first catalog, account/OTP, cart, price quote, checkout, domestic payment verification.
- Admin catalog and pricing module with `FX_BASED`, `BULK_COST`, `FIXED_IRR`; rate history and simulation.
- Configurable KYC rules (amount, single-item, flags, AND/OR), verified outcomes and manual fallback.
- Manual fulfillment, stock controls, order status, support tickets plus integrated live chat, admin alerts.

### Phase 2 — operational maturity

- Supplier API fulfillment, automated code vault release, stock/low-margin alerts, refund workflows.
- Deeper risk/velocity detection, staff approval rules, advanced reporting, support SLA dashboards, bot FAQ/order lookup.

### Phase 3 — optimization

- Pricing experiments and promotions, richer cost allocation, provider redundancy, customer loyalty, predictive support triage, and automated supplier comparisons where authorized.

## 15. Key product/architecture recommendations

1. **Use a modular monolith first** with clear pricing, payments, KYC, fulfillment, and support modules; a microservices architecture is unnecessary for a first release.
2. **Put pricing math on the server** and store every version; do not recompute independently in the browser or in an admin spreadsheet.
3. **Make the support system replaceable** using an adapter, and own the ticket records to prevent vendor lock-in.
4. **Require KYC before payment when possible**; doing so reduces refund burden and avoids leaving paid orders blocked by missing identity evidence.
5. **Separate order value from risk exposure** by assessing both current cart and rolling historical spend; this makes splitting purchases less effective.
6. **Maintain a supplier/publisher compliance gate** for every game and fulfillment method; a technical ability to top up is not proof of permission to resell.
7. **Show truthful ETA by SKU and supplier**, and auto-escalate overdue deliveries. This is especially important for trust in digital goods.
8. **Use a staged exchange-rate publish workflow** rather than instantly changing prices on every keystroke; keep an emergency pause switch for rate anomalies.
9. **Require explicit IRR/toman units everywhere**, including API adapters and admin input, to avoid tenfold charging errors.
10. **Include a basic fraud/dispute operation from day one**, not after first chargebacks.

## 16. Open decisions before development sign-off

- Which game currencies and exact fulfillment methods are authorized and intended for launch? Which providers/suppliers are contractually approved?
- Are products code-based, player-ID top-ups, or both? Can the supplier certify legitimate sourcing?
- What are the **business-approved** KYC thresholds, levels, product flags, monthly aggregation periods, and appeal requirements? What is legally required vs a voluntary fraud policy?
- Which approved KYC and Iranian payment providers will contract for this product category, and which APIs are available?
- Which pricing methodology should apply per game: reference face USD, supplier cost USD, supplier cost IRR, target gross margin, or markup? How often is the admin rate reviewed?
- Which supplier cost allocation, card processing fees, taxes, and refund costs must be included in gross-margin calculation?
- Expected daily orders, operational hours, standard/manual fulfillment SLA, staff headcount, and customer support hours?
- Do support agents need their own panel, or will a connected Chatwoot/local vendor inbox plus BixyShop ticket dashboard suffice?
- What data-residency, ID document retention, and permissible automated identity checks apply after local legal review?

## 17. Vendor research notes and sources (checked 2026-11-23)

These are **candidates, not endorsements or assertions of current pricing/contract eligibility**. Recheck commercial terms, accessibility from Iran, security, data retention and support levels before signing.

- **Chatwoot:** [official documentation](https://www.chatwoot.com/help-center), [automation rules](https://www.chatwoot.com/hc/user-guide/articles/1677689800-how-to-use-automation), [webhooks](https://www.chatwoot.com/hc/user-guide/articles/1677693021-how-to-use-webhooks), [mobile support agent app](https://www.chatwoot.com/mobile-apps).
- **Rayachat (رایاچت, distinct from Raychat/رایچت):** [product site](https://rayachat.net/), [API and webhook docs](https://rayachat.net/developers), [pricing](https://rayachat.net/pricing). Publishes a human-handoff flow and API integration information.
- **Goftino (گفتینو):** [product site](https://www.goftino.com/); site describes live chat, multi-agent support, automated messages and widget customization.
- **Raychat (رایچت):** [official help center](https://help.raychat.io/) describes operator messaging, web app and integrations; independently verify current service and plan details.
- **Payment candidates:** [ZarinPal](https://www.zarinpal.com/), [NextPay API documentation](https://nextpay.org/nx/docs). Require explicit merchant onboarding and permitted business-category review.
- **Iranian verification candidate:** [Finnotech Shahkar matching API description](https://skmtc.dev/finnotech/apis/finnotech/docs/facility/v2/clients/%3AclientId/shahkar/verify/get); [api.ir TypeScript SDK](https://github.com/api-ir/typescript-sdk). Provider availability/authorization must be confirmed.
- **Publisher restrictions:** [Riot virtual-content terms](https://www.riotgames.com/en/terms-of-service), [Riot prepaid-code guidance](https://support.riotgames.com/en-us/riot/store/prepaid-cards-cash-codes-content-codes), [PUBG MOBILE unauthorized-third-party-purchase notice](https://www.pubgmobile.com/webplat/info/news_version3/35372/57705/57706/57821/57846/57847/m22591/202106/891416.shtml). These underscore the need for game-by-game reseller approval and careful customer disclosures.

## 18. Additional product recommendations (proposed; not mandatory requirements)

The recommendations in this section are **product-design proposals**, distinct from the committed requirements and acceptance criteria above. The product owner should review and explicitly accept, revise, or defer each one. Priorities reflect a suggested launch sequence, **not** legal obligations.

### 18.1 Make pricing a reusable, configurable engine — **High / MVP**

- Assign a default pricing strategy to each game, with SKU-level overrides (`FX_BASED`, `BULK_COST`, `FIXED_IRR`, or a vetted `CUSTOM_FORMULA`). Do not hard-code different calculations into individual product pages.
- Let admins edit **formula parameters** (USD reference price, supplier acquisition cost, target gross margin or markup, fees, rounding increment, and pricing bounds), not arbitrary executable code.
- Add a **simulation and bulk-change preview** before publishing a new USD→IRR rate: show old/new prices, percent changes, negative-margin products, and affected games. Keep a versioned rollback or republish path.
- Record a price snapshot when the checkout quote is created, so that later exchange-rate edits never change an agreed/paid purchase.

**Why:** One daily exchange-rate update should reprice only the relevant products, while the discounted-inventory products remain tied to their actual acquisition economics. This limits manual editing errors and protects margins.

### 18.2 Prefer an adaptable help-desk provider over building live chat from scratch — **High / MVP**

- **First integration candidate:** evaluate **self-hosted Chatwoot** for its shared agent inbox, live chat, assignment, automation, and webhooks. Confirm Persian/RTL usability, hosting costs, operational support, and local accessibility in Iran during a real pilot.
- **Locally focused alternatives to evaluate:** **Rayachat**, **Goftino**, and **Raychat**. Compare API/webhook support, ticket persistence, mobile agent experience, pricing, data handling, and service availability rather than selecting solely on advertised features.
- Keep **BixyShop-owned ticket IDs and records** linked to orders and customers. Use an integration adapter to sync conversation IDs and agent events, avoiding irreversible dependency on one provider.
- Notify the assigned admin team when customers create high-priority tickets, request live agents, or hit an unresolved-ticket SLA. Provide in-app notification first, with optional SMS or other locally reliable escalation channels.

**Why:** This achieves an operable support workflow sooner and allows conversations to continue as persistent tickets when no agent is online.

### 18.3 Keep Iranian identity checks configurable and reviewable — **High / MVP**

- Maintain separate, versioned policies for **single expensive SKU**, **overall order total**, **selected products**, and **compound AND/OR conditions**, with the highest applicable verification level taking precedence.
- Add an **admin policy test/simulator** showing whether a sample cart triggers verification, which exact rule matched, and the customer-facing message. Audit policy changes and provide an appeal/manual-review route.
- Treat national-ID/mobile matching, KYC thresholds, data collection, and identity-document retention as **locally validated decisions** requiring review by counsel, PSPs, and authorized identity providers. Do not present invented numeric thresholds as Iranian legal rules.
- Where verification is mandatory, prefer completing it before payment; if verification is unavailable, safely hold the order rather than bypass it.

**Why:** Risk policy will change as the product catalog and payment relationships evolve. A configurable, explainable system is safer than a single fixed threshold.

### 18.4 Add a supplier and publisher approval gate per product — **Critical / Before launch**

- Before a SKU goes live, require documented review of the **publisher/distributor terms**, **permitted fulfillment method**, **supplier provenance**, **region/platform restrictions**, and **payment-provider acceptance** of that specific product class.
- Track who approved the listing, when it was reviewed, evidence/reference links, expiry or next review date, and any restrictions; automatically prevent publishing products still awaiting approval.
- Display region/eligibility notes and a realistic delivery method/ETA to customers. Do not claim official authorization without evidence.

**Why:** The existence of a technically feasible top-up or currency supplier does not by itself establish permission to resell that currency. See the publisher references in Section 17.

### 18.5 Treat chat, tickets, and orders as one customer-support workflow — **High / MVP**

- Every ticket may be linked to an order, product, payment, or delivery incident; the support agent should see **permitted status and timeline** without gaining access to unnecessary KYC details.
- Allow a live-chat exchange to be converted into a ticket with transcript/context and ownership preserved, and allow the customer to reopen it from their account.
- Include ticket states (`OPEN`, `WAITING_FOR_CUSTOMER`, `WAITING_FOR_STAFF`, `ESCALATED`, `RESOLVED`, `CLOSED`), priority, assignment, and a searchable event history.
- Use configurable first-response and resolution targets, and avoid duplicate notifications when a bot and a human both process the same event.

**Why:** Order-linked support sharply reduces back-and-forth when resolving missing deliveries, mistaken player IDs, or payment disputes.

### 18.6 Make price changes and high-risk admin actions auditable — **High / MVP**

- Log who changed exchange rates, formulas, KYC rules, refunds, supplier costs, or order fulfillment state, plus before/after values and effective versions.
- Require explicit confirmation for broad price publications; consider two-person approval for abnormal FX movements, unusually low margins, and high-value refunds.
- Include an emergency **pause checkout for affected SKUs** control if a supplier fails, a price rule is invalid, or the exchange rate becomes stale.

**Why:** A single operational mistake can affect many orders in a fast-moving currency market.

### 18.7 Prioritize operational trust at launch — **Medium / MVP**

- Show accurate **delivery ETA, availability, identity-check prerequisites, refund eligibility, and final IRR/toman amount** before checkout.
- Provide an order-tracking timeline and automatic alerts for paid-but-undelivered orders, provider failures, and inventory shortages.
- Publish Persian-language support hours and explain what happens when live agents are offline.

**Why:** Clear status visibility and escalation reduce avoidable support requests and customer uncertainty.

### 18.8 Design for Iranian infrastructure constraints — **High / MVP**

- Verify that payment, SMS, identity-check, support, hosting, media, monitoring, and admin-notification dependencies actually work for Iranian users and staff under realistic network conditions.
- Avoid making checkout depend on an international service that cannot be reliably reached; add retry queues, graceful failure messages, and manual fallback procedures where appropriate.
- Run end-to-end tests on mobile devices with Persian RTL, local number formats, and clearly labeled IRR/toman conversions.

**Why:** A technically complete storefront is not launch-ready unless its critical paths are available in its target market.

**Decision record:** For each recommendation, the product owner should record `Accepted / Deferred / Rejected`, owner, target phase, and any implementation trade-offs during architecture planning. The chosen decisions can then be promoted into the formal requirements in Sections 3–14.

---

**Document owner:** BixyShop product team  
**Next artifact recommended:** `architecture.md` defining modules, database schemas, provider adapters, order/KYC state diagrams and detailed pricing-rule examples.
