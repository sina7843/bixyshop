# BIXY-02 contracts (catalog, suppliers, compliance gate, inventory, store browsing)

Stage prompt: `prompts/02-catalog-suppliers-inventory.md`. Builds on `docs/bixy-01-contracts.md` (auth, RBAC, audit,
errors, CSRF, rate limiter). Decisions and client-voice conflicts: `DECISIONS.md` rows dated 2026-12-15.

## Data (migration `apps/api/drizzle/0004_catalog.sql`)
- `categories` (slug PK, title_fa, sort; the migration inserts `mobile-games`, `pc-games`, `gift-cards`, `game-currency`).
- `games` (slug unique, name_fa, name_en, publisher, unit_name, categories[], platforms[], regions[], delivery_note, about,
  image, artwork_permission_ref, status draft|published|hidden, is_demo, search_text = `foldSearch(fa + en + slug)`).
- `packages` = PRD SKUs (game, label, unit_name, platform, region, fulfillment_type code|player_topup|manual, eta_minutes,
  region_locked, restrictions, price_mode fixed|usd, price_irr bigint, V-01 fields usd_cents / dollar_name /
  profit_percent_bp / profit_fixed_irr, tag, note, available (sale switch), listed (asked to sell), low_stock_threshold).
- `order_fields` = PRD product_fulfillment_fields (game, key, label, type text|number|choice, required, help,
  min/max length, options[], package_ids[] null = all). The «رمز» type is refused by the api (`FIELD_TYPE_BLOCKED`).
- `suppliers` (name unique, kind publisher|distributor|reseller, contact_ref, provenance required, status active|suspended).
- `publisher_policy_reviews` (package, supplier, publisher_terms_ref, evidence_ref, supply_path, fulfillment_type,
  regions[], platforms[], psp_category_accepted, psp_ref, restrictions, review_due_at, status
  pending|approved|rejected|revoked, submitted_by/at, decided_by/at, decision_note). bixy_app has no DELETE on it.
- `supplier_batches` (package, supplier, currency USD|IRR, amount_paid_minor / fees_minor in US cents or rial,
  units_received, units_available, units_reserved, usd_irr_rate (USD only, informational), invoice_ref, region,
  purchased_at, expires_at). CHECKs keep counts ≥ 0 and available + reserved ≤ received.
- `inventory_units` = code vault (package, batch, code_enc AES-256-GCM `v1.` format with the package id as AAD,
  code_hash HMAC unique per package, status available|reserved|delivered|void, hold_id).
- `inventory_holds` = PRD inventory_reservations (hold_id groups rows per batch, quantity, status held|released|consumed,
  expires_at).

## Sale gate (`apps/api/src/modules/catalog/gate.ts`)
Computed on every read from the current approved review (no job, so expiry and revocation act at once). Approving a
review supersedes older approvals of the package (status `revoked`, note `superseded by <id>`, audit
`catalog.review.superseded`), so there is one current approval and a revoke never revives old evidence. Sellable stock
is the available units of unexpired batches **from the approved review's supplier only** (`approvedSupplierOf`); batches
of other suppliers are recorded but never count. Reasons
(`GATE_REASONS` in `packages/shared/src/catalog.ts`, Persian in `GATE_REASON_FA`):
- compliance (only a review clears them): `DEMO`, `NO_APPROVAL`, `APPROVAL_EXPIRED`, `METHOD_NOT_APPROVED`,
  `REGION_NOT_APPROVED`, `PLATFORM_NOT_APPROVED`, `PSP_NOT_ACCEPTED`, `SUPPLIER_SUSPENDED`, `NO_PLAYER_FIELD`;
- operational: `GAME_NOT_PUBLISHED`, `NOT_LISTED`, `SALE_OFF`, `NO_PRICE`, `OUT_OF_STOCK`, `CHECKOUT_CLOSED`
  (`NODE_ENV=production` without `PRODUCTION_CHECKOUT_ENABLED`).
- `PATCH /api/admin/packages/:id { listed: true }` → 409 `APPROVAL_REQUIRED` `{ details: { reasons } }` while any
  compliance reason holds. Store visibility: published game and (demo, browse-only) or (listed and no compliance reason).
  `purchasable` = no reason at all. Mocks never make anything sellable in production.

## Public API (no session needed)
- `GET /api/categories` → `{ categories: [{ slug, titleFa, gameCount }] }`.
- `GET /api/games?q=&category=&platform=&page=&pageSize≤48` → `{ games: PublicGame[], page, pageSize, total }`;
  published only; `q` folded like the web (ی/ي، ک/ك، case, spaces, ZWNJ), LIKE wildcards literal.
- `GET /api/games/:slug` → `{ game: PublicGameDetail }` with the visible packages (`PublicPackage`: priceIrr string,
  etaMinutes, region, regionLocked, restrictions, fulfillmentType, availability in_stock|low|out_of_stock, purchasable,
  public reasons only, fields). Images only with an artwork permission reference.
- `POST /api/packages/:id/fields/check { values }` → 200 `{ ok }` or 422 `FIELDS_INVALID` `details: [{ key, code }]`
  (UNKNOWN = over-specified, REQUIRED, FORMAT, LENGTH, CHOICE, NOT_ACCEPTED). Code packages take no fields. 60 per
  minute per IP. Values are not stored or logged. Same rules on the web: `checkOrderFields` (shared).

## Admin API (staff + MFA + `edit`; decisions need `settings`)
- Games: `GET/POST /api/admin/products`, `GET/PATCH /api/admin/products/:gameId`, `PUT /api/admin/products/:gameId/field-order`.
- Packages: `POST /api/admin/products/:gameId/packages`, `GET/PATCH /api/admin/packages/:id` (GET also returns reviews,
  batches, the first 500 code unit ids/status as `units`, `unitsTotal` and `unitCounts` by status, never code contents;
  the package carries `approvedSupplierId`). Platform/region must be the game's; fixed price must be a whole
  toman (IRR multiple of 10); a `usd` package has no price until BIXY-03.
- Fields: `POST /api/admin/products/:gameId/fields`, `PATCH/DELETE /api/admin/fields/:id` (≤ 20 per game).
- Suppliers: `GET/POST /api/admin/suppliers`, `PATCH /api/admin/suppliers/:id`.
- Reviews: `GET/POST /api/admin/packages/:id/reviews` (must match the package's method, region and platform; supplier
  active; next review date in the future), `POST /api/admin/reviews/:id/decision { decision: approved|rejected|revoked }`
  (`settings`; the submitter cannot approve or reject: `SEPARATION_OF_DUTIES`; row lock + status check, so a second
  decision is 409).
- Inventory: `GET/POST /api/admin/inventory/batches` (USD ≤ 2 decimals, IRR whole rial, IRR has no USD rate, region =
  package region, code packages need exactly `unitsReceived` distinct codes), `POST /api/admin/inventory/batches/:id/adjust
  { delta, reason }` (non-code only; atomic conditional update, 0 ≤ available ≤ received − reserved), `GET
  /api/admin/inventory/units?packageId=&batchId=&status=&offset=` → `{ units (≤ 500), total, counts }`, `POST /api/admin/inventory/units/:id/void { reason }`.
- Batch DTO: amounts in major units of the batch currency (`"80.00"` USD, `"800000"` IRR), `unitCost` = (paid + fees) /
  units received, 4 decimals, in that currency (PRD §6.4: actual cost, never face value, IRR never × USD rate).
- Every write is audited in the same transaction (`catalog.*`, `supplier.*`, `inventory.*`); code contents never enter
  audit metadata (count only).

## Inventory primitives for BIXY-05 (`apps/api/src/modules/catalog/inventory.ts`)
- `holdStock(db, packageId, quantity, ttlSeconds = 900)` → `{ holdId, expiresAt }` or `OUT_OF_STOCK`: locks the package's
  batches of the approved supplier (`FOR UPDATE`, oldest first), moves units from available to reserved, reserves vault
  rows for code packages. No approved review → `OUT_OF_STOCK`.
- `releaseHold(db, holdId)`: idempotent. `releaseExpiredHolds(db, now?)` releases every held row past `expires_at` and
  returns the count; nothing schedules it yet: BIXY-05 runs it (sweeper / before quoting) and adds consume / deliver
  (decrypt a code only for the entitled customer).
- Vault keys: HKDF-SHA256 of `MFA_ENCRYPTION_KEY` with labels `bixyshop:code-vault:v1` / `bixyshop:code-hash:v1`.
  Release gate: no real codes before a dedicated `CODE_VAULT_KEY` with versioning and a re-encrypt tool (`DECISIONS.md`).

## Demo seed
`npm run db:seed:demo -w @bixyshop/api` (needs `DATABASE_URL`): four fictional `is_demo` games with packages, no
supplier, no review: browse-only, never purchasable. Idempotent; also restores the reference categories. E2E runs it
(`e2e/global-setup.ts`, `scripts/e2e-stack.mjs`).

## Web
- `src/lib/catalog.ts` (`useCatalog`, `searchGames`, `loadCategories`, `irrToToman`, `etaFa`), `src/lib/admin-catalog.ts`
  (admin shapes, `tomanToIrr`), `src/lib/seo.ts` (`setPageMeta`), `src/components/OrderFields.vue`.
- Real loaders (fixtures off): `/` (categories + games), `/games`, `/games/:slug`, search, `/admin/products`,
  `/admin/products/:gameId/packages/new`; new pages `/admin/packages/:packageId`, `/admin/suppliers`. `?fixture=design`
  still renders the boards' samples.
