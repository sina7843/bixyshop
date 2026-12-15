# BIXY-03 contracts (pricing engine, USD→IRR rate versions, publications, quotes)

Stage prompt: `prompts/03-pricing-fx-quotes.md`. Builds on `docs/bixy-01-contracts.md` (auth, RBAC, audit, errors,
CSRF, rate limiter) and `docs/bixy-02-contracts.md` (catalog, gate, batches). Decisions and client-voice conflicts:
`DECISIONS.md` rows dated 2026-12-15 (BIXY-03).

## Data (migration `apps/api/drizzle/0005_pricing.sql`)
- `fx_series`: a named USD→IRR rate («دلار عمومی», «دلار پابجی», V-01). `method` manual|service (service refused until
  a feed is approved), `stale_after_hours` (24), `pause_when_stale` (false), `approval_threshold_bp` (1000 = 10%).
- `fx_rate_versions`: immutable versions per series (`version` 1, 2, …), `rate_irr` numeric(20,4) = IRR per 1 USD
  (> 0), reason, source, `rollback_of`, status pending_approval|scheduled|published|rejected, `effective_at`,
  proposer, approver, `published_at`, `publication_id`. Current rate = latest `published_at` (then version).
- `pricing_rules`: immutable versions, scope = one game (default) or one package (override); mode
  `FX_BASED|BULK_COST|FIXED_IRR|CUSTOM_FORMULA`, `fx_series_id`, `params` jsonb (shared zod `RULE_PARAMS`), reason,
  `expires_at` (package overrides only), status active|pending_approval|rejected, `approved_by` (below-floor approval).
  Effective rule = newest active unexpired package rule, else the newest active game rule, else none.
- `price_publications`: one reprice run (job): kind rate|rule|package|cost|override_expired|migration, status
  running→done, changed/unchanged/blocked counts.
- `sku_prices`: immutable price history, one row per package per publication: price (null = blocked), previous price,
  rule, rate version (only when the price used the rate), error, margin, `inputs` (mode, params, USD price, rate, cost,
  steps) so every quoted price can be reconstructed.
- `price_quotes`: immutable quote snapshot (lines jsonb, subtotal/fees/tax/total IRR, `expires_at`,
  `previous_quote_id`, `requires_confirmation`, `confirmed_at`, HMAC `signature`).
- `packages` gains `sku_price_id` (row behind `price_irr`) and `fx_series_id` (the dollar the price depends on; null =
  no FX term). `price_irr` is written only by the engine (`repricePackages`).
- Trigger `bixy_guard_immutable(allowed columns…)` refuses UPDATE of other columns and every DELETE on rate versions,
  rules, sku prices and quotes. bixy_app has SELECT, INSERT, UPDATE and no DELETE on the six new tables.
- The migration turns every BIXY-02 fixed price into a FIXED_IRR rule + first publication (`kind = migration`).

## Engine (`apps/api/src/modules/pricing/engine.ts`, pure)
Exact BigInt fractions; no floats; no eval. Output: an integer IRR price rounded to `roundingIncrementIrr` (multiple
of 10, default 10 = a whole toman) half up (default) or up.
- `FX_BASED`: USD price × rate × (1 + markupBp) + fixedFeeIrr. Cost for the margin = USD × rate.
- `BULK_COST`: weighted average of (amount paid + fees) / units received over the approved supplier's unexpired
  batches that still hold units; USD batches × the rule's rate, IRR batches never × a rate; + allocatedCostIrr;
  ÷ (1 − targetMarginBp − paymentFeeBp); + fixedFeeIrr. `usesFx` only when a USD batch was converted.
- `FIXED_IRR`: priceIrr (whole toman); optional costIrr for the margin estimate; never uses a rate.
- `CUSTOM_FORMULA` templates: `fx_markup_min_profit` (max(base × (1 + markup), base + minProfitIrr) + fixed fee) and
  `irr_cost_markup` (costIrr × (1 + markup) + fixed fee, no FX).
- Common params: minPriceIrr (raises the price, `clamped: 'min'`), maxPriceIrr (above → `ABOVE_MAX`, blocked),
  floorMarginBp (gross margin of the sale price; payment fee counts as cost, the fixed fee as profit).
- Errors: formula errors `DIVISOR_NON_POSITIVE`, `NEGATIVE_PRICE` (≤ 0), `ABOVE_MAX`, `CURRENCY_MISMATCH` refuse a
  save; data errors `MISSING_USD_PRICE`, `MISSING_RATE`, `MISSING_COST` leave the package without a price (NO_PRICE);
  `MARGIN_BELOW_FLOOR` blocks unless the rule carries a second person's approval.
- markupBp is a percent of cost, targetMarginBp a percent of the sale price (20% markup on 720,000 = 864,000; 20%
  margin = 900,000).

## Service (`apps/api/src/modules/pricing/service.ts`)
- `repricePackages(tx, ids, pub)`: locks the packages, records a publication and one `sku_prices` row per priced
  package, writes `price_irr`, `sku_price_id`, `fx_series_id`. Packages without a rule are left alone (unless an
  earlier price must be taken off: `NO_RULE`).
- `publishRateVersion`, `runPricingSchedule(db, now)` (server.ts, every 60 s: due scheduled rates, lapsed overrides;
  row locks with SKIP LOCKED), `repriceIfCostBased` (catalog: new batch, review approve/revoke), `syncLegacyRule`
  (catalog package form fields → package rule), `evaluatePackages` (what-if rate, draft rules).

## Admin API (staff + MFA)
`rates` = change rates and rules; `edit` may also read and simulate; `settings` approves below-floor rules.
- `GET /api/admin/rates` (rates|edit) → `{ series: FxSeriesDto[], log }` (current version, stale, paused, linked
  packages, pending versions; last 30 versions with their publication counts).
- `POST /api/admin/rates/dollars` { name, method, rateIrr, staleAfterHours?, pauseWhenStale?, approvalThresholdBp? }
  → 201; `service` → 409 `RATE_SERVICE_NOT_CONFIGURED`; duplicate → 409 `NAME_TAKEN`. `PATCH /api/admin/rates/dollars/:id`
  { staleAfterHours?, pauseWhenStale?, approvalThresholdBp? } (`settings` only: these are the controls on the `rates`
  operator). `approvalThresholdBp` is 0–3000 (30% cap) on create and update.
- `POST /api/admin/exchange-rates/preview` { seriesId, rateIrr } → `RatePreview` (old/new IRR per affected package,
  change bp, margin, error, `large` ≥ 10%, `requiresApproval`). No writes.
- `POST /api/admin/exchange-rates/publish` { seriesId, rateIrr, reason, source?, effectiveAt?, rollbackOf? } → 201
  `{ version, publication }`: change ≥ threshold against any rate published in the last 24 h, the rate current
  24 h ago or any scheduled version → `pending_approval` (also `requiresApproval` in the preview); future `effectiveAt` → `scheduled`; else
  published now with its reprice publication. Rollback = a NEW version with exactly the old
  version's rate (another `rateIrr` → 422).
- `POST /api/admin/exchange-rates/versions/:id/decision` { decision } (rates; not the proposer: `SEPARATION_OF_DUTIES`;
  a second decision on the same version → 409).
- `GET /api/admin/pricing/publications/:id` → job status.
- `GET /api/admin/pricing/packages/:id` (rates|edit) → effective rule, evaluation (steps, margin), rate, all rule
  versions of the package and its game, last 30 price rows.
- `PUT /api/admin/pricing/packages/:id/rule`, `PUT /api/admin/pricing/games/:id/rule` { mode, fxSeriesId, params,
  reason, expiresAt?, allowBelowFloor? } → 201 `{ rule, publication, checks }`; `PRICING_INVALID` 422, `MARGIN_FLOOR`
  409 (or `pending_approval` with `allowBelowFloor`).
- `POST /api/admin/pricing/rules/:id/decision` (settings, not the creator).
- `POST /api/admin/pricing/simulate` (rates|edit) { packageId? | usdCents?, mode, fxSeriesId, params, rateIrr? }.
- The catalog package form fields (V-01) stay: «ثابت» → FIXED_IRR rule, «از دلار» (`dollarName` must name an existing
  dollar) → FX_BASED rule with markupBp = profitPercentBp and fixedFeeIrr = profitFixedIrr. A rule is written only when a price
  field of the chosen mode changes value; `price_irr` sent by the form is the rule's price, never stored directly.
  Without `rates` the form may replace only a rule it could have written (no BULK_COST/CUSTOM_FORMULA, no expiry,
  no below-floor approval, no extra params): otherwise 403 `FORBIDDEN` with `details.reason = PRICING_RULE_MANAGED`.
  Same `PRICING_INVALID` / `MARGIN_FLOOR` checks and `pricing.rule.create` audit as the pricing page. Admin stock
  adjust and unit void re-price BULK_COST when a batch empties or refills.

## Quotes (`apps/api/src/modules/pricing/quotes.ts`; signed-in customer)
- `POST /api/checkout/quote` { lines: [{ packageId, quantity 1–10 }] (≤ 20, unique) } → 201 `QuoteDto`. Releases
  expired holds, re-evaluates the sale gate and stock per line (`NOT_PURCHASABLE` 409 with reasons, `OUT_OF_STOCK`
  in reasons), prices from the package's current `sku_prices` row. Currency `IRR`; fees and tax are an explicit 0
  (no policy approved). TTL `QUOTE_TTL_SECONDS` (900). 30 per minute per user. No stock hold, no order, no charge.
- `GET /api/checkout/quote/:id` (owner, signature checked: `QUOTE_INVALID`), `POST …/validate`, `POST …/requote` (same
  lines at today's prices; every requote sets `requiresConfirmation`, changed or not; `changed` says whether the amount moved), `POST …/confirm`.
- BIXY-05 must call `loadValidQuote(db, cfg, quoteId, userId, now?)`: unexpired (`QUOTE_EXPIRED`), untampered,
  owned, confirmed when required (`QUOTE_CONFIRMATION_REQUIRED`), and its packages still pass the sale gate with
  stock (`checkPurchasable`, `NOT_PURCHASABLE` 409). Order lines copy the quote lines unchanged; the stock hold at
  order creation stays the authoritative stock check.
- Migration 0006: `price_publications` rows change only status, counts and `finished_at`, and only while `running`;
  no DELETE.

## Gate
New reason `PRICE_PAUSED` (public): the package's price depends on a dollar with `pause_when_stale` whose last
published rate is older than `stale_after_hours`. «ثابت» and IRR-cost packages never pause.

## Web
- `/admin/rates` on the API (dollars, change log, pending approvals, «دلار تازه», «ویرایش نرخ» with the server preview;
  «ذخیره تغییرات» and «به‌روزرسانی از سرویس» explain that a rate service and the profit/discount order are not built).
- New `/admin/pricing/packages/:packageId` (`rates`): effective rule, simulation, new rule version (package or game
  default), manual override with expiry, below-floor approval, rule versions, price history.
- Package form: real dollars, server price preview. Helpers in `apps/web/src/lib/pricing.ts` (`irrToTomanText`,
  `bpText`, `percentToBp`). `/admin/discounts` stays unavailable (not in ACCEPT WHEN).
