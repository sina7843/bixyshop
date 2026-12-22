import { sql } from 'drizzle-orm'
import { bigint, boolean, check, index, integer, jsonb, numeric, pgEnum, pgTable, primaryKey, smallint, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core'
import { FULFILLMENT_TYPES, GAME_STATUSES, LINE_STATUSES, ORDER_STATUSES, PACKAGE_TAGS, PAYMENT_STATUSES, ROLES, STORED_FIELD_TYPES, TICKET_PRIORITIES, TICKET_STATUSES } from '@bixyshop/shared'

const tz = (name: string) => timestamp(name, { withTimezone: true, mode: 'date' })
const createdAt = () => tz('created_at').notNull().defaultNow()

export const userStatus = pgEnum('user_status', ['active', 'blocked'])
export const roleEnum = pgEnum('role', ROLES)
export const sessionKind = pgEnum('session_kind', ['customer', 'staff'])
export const providerStatus = pgEnum('provider_status', ['ok', 'degraded', 'down', 'mock'])

export const users = pgTable('users', {
  id: uuid('id').primaryKey().defaultRandom(),
  phoneE164: text('phone_e164').notNull().unique(),
  displayName: text('display_name'),
  status: userStatus('status').notNull().default('active'),
  createdAt: createdAt(),
  updatedAt: tz('updated_at').notNull().defaultNow(),
})

export const userRoles = pgTable(
  'user_roles',
  {
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    role: roleEnum('role').notNull(),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.role] })],
)

/** id = SHA-256 (hex) of the raw session token; the raw token only lives in the bx_sid cookie. */
export const sessions = pgTable(
  'sessions',
  {
    id: text('id').primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    kind: sessionKind('kind').notNull(),
    mfaVerifiedAt: tz('mfa_verified_at'),
    createdAt: createdAt(),
    lastSeenAt: tz('last_seen_at').notNull().defaultNow(),
    idleExpiresAt: tz('idle_expires_at').notNull(),
    absoluteExpiresAt: tz('absolute_expires_at').notNull(),
    revokedAt: tz('revoked_at'),
    ipHash: text('ip_hash'),
    userAgent: text('user_agent'),
  },
  (t) => [index('sessions_user_id_idx').on(t.userId)],
)

/** code_hash = HMAC-SHA256(OTP_PEPPER, challengeId:code). Raw codes are never stored here. */
export const otpChallenges = pgTable(
  'otp_challenges',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    phoneE164: text('phone_e164').notNull(),
    codeHash: text('code_hash').notNull(),
    attempts: integer('attempts').notNull().default(0),
    expiresAt: tz('expires_at').notNull(),
    consumedAt: tz('consumed_at'),
    ipHash: text('ip_hash'),
    createdAt: createdAt(),
  },
  (t) => [index('otp_challenges_phone_idx').on(t.phoneE164, t.createdAt)],
)

export const rateLimitCounters = pgTable(
  'rate_limit_counters',
  {
    key: text('key').notNull(),
    windowStart: tz('window_start').notNull(),
    count: integer('count').notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.key, t.windowStart] })],
)

/** enrolled_at is null while enrollment awaits its confirm code; started_at = when that pending secret was issued. */
export const staffMfa = pgTable('staff_mfa', {
  userId: uuid('user_id')
    .primaryKey()
    .references(() => users.id, { onDelete: 'cascade' }),
  totpSecretEnc: text('totp_secret_enc').notNull(),
  enrolledAt: tz('enrolled_at'),
  lastUsedStep: bigint('last_used_step', { mode: 'number' }),
  startedAt: tz('started_at').notNull().defaultNow(),
})

/**
 * One-time code an operator hands to a new staff member (provisioning CLI); first TOTP enrollment needs it,
 * so completing SMS OTP alone can't bind an authenticator. code_hash = SHA-256 of the code (high entropy).
 */
export const mfaEnrollmentCodes = pgTable('mfa_enrollment_codes', {
  userId: uuid('user_id')
    .primaryKey()
    .references(() => users.id, { onDelete: 'cascade' }),
  codeHash: text('code_hash').notNull(),
  expiresAt: tz('expires_at').notNull(),
  usedAt: tz('used_at'),
  createdAt: createdAt(),
})

/** Append-only (UPDATE/DELETE blocked by trigger in migration 0001). */
export const auditEvents = pgTable(
  'audit_events',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    actorUserId: uuid('actor_user_id'),
    action: text('action').notNull(),
    targetType: text('target_type'),
    targetId: text('target_id'),
    metadata: jsonb('metadata').$type<Record<string, unknown>>().notNull().default({}),
    ipHash: text('ip_hash'),
    createdAt: createdAt(),
  },
  (t) => [index('audit_events_created_idx').on(t.createdAt), index('audit_events_actor_idx').on(t.actorUserId)],
)

export const providerHealth = pgTable('provider_health', {
  provider: text('provider').primaryKey(),
  kind: text('kind').notNull(),
  status: providerStatus('status').notNull(),
  detail: text('detail'),
  checkedAt: tz('checked_at').notNull().defaultNow(),
})

/** Written by the mock SMS provider only; read by the protected dev inbox. */
export const smsOutbox = pgTable(
  'sms_outbox',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    phoneE164: text('phone_e164').notNull(),
    template: text('template').notNull(),
    body: text('body').notNull(),
    provider: text('provider').notNull(),
    status: text('status').notNull(),
    createdAt: createdAt(),
  },
  (t) => [index('sms_outbox_phone_idx').on(t.phoneE164, t.createdAt)],
)

// ---- BIXY-02 catalog, suppliers, compliance reviews, inventory ---------------------------------------

export const gameStatus = pgEnum('game_status', GAME_STATUSES)
export const fulfillmentType = pgEnum('fulfillment_type', FULFILLMENT_TYPES)
export const fieldType = pgEnum('order_field_type', STORED_FIELD_TYPES)
export const packageTag = pgEnum('package_tag', PACKAGE_TAGS)
export const priceMode = pgEnum('price_mode', ['fixed', 'usd'])
export const supplierKind = pgEnum('supplier_kind', ['publisher', 'distributor', 'reseller'])
export const supplierStatus = pgEnum('supplier_status', ['active', 'suspended'])
export const reviewStatus = pgEnum('review_status', ['pending', 'approved', 'rejected', 'revoked'])
export const procurementCurrency = pgEnum('procurement_currency', ['USD', 'IRR'])
export const unitStatus = pgEnum('inventory_unit_status', ['available', 'reserved', 'delivered', 'void'])
export const holdStatus = pgEnum('inventory_hold_status', ['held', 'released', 'consumed'])

export const categories = pgTable('categories', {
  slug: text('slug').primaryKey(),
  titleFa: text('title_fa').notNull(),
  sort: integer('sort').notNull().default(0),
})

export const games = pgTable(
  'games',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    slug: text('slug').notNull().unique(),
    nameFa: text('name_fa').notNull(),
    nameEn: text('name_en').notNull(),
    publisher: text('publisher'),
    unitName: text('unit_name').notNull(),
    categories: text('categories').array().notNull().default(sql`'{}'::text[]`),
    platforms: text('platforms').array().notNull(),
    regions: text('regions').array().notNull(),
    deliveryNote: text('delivery_note'),
    about: text('about'),
    /** Store image path; shown only with a recorded artwork permission (PRD §3.2). */
    image: text('image'),
    artworkPermissionRef: text('artwork_permission_ref'),
    status: gameStatus('status').notNull().default('draft'),
    /** Fictional demo item: browse-only, never purchasable. */
    isDemo: boolean('is_demo').notNull().default(false),
    /** BIXY-04: a game risk flag (PRD §5.3), read by `sku_high_risk` KYC conditions. */
    kycHighRisk: boolean('kyc_high_risk').notNull().default(false),
    /** foldSearch(nameFa + nameEn + slug), written by the api. */
    searchText: text('search_text').notNull(),
    createdBy: uuid('created_by'),
    createdAt: createdAt(),
    updatedAt: tz('updated_at').notNull().defaultNow(),
  },
  (t) => [index('games_status_idx').on(t.status)],
)

/** A package (PRD: SKU / denomination). */
export const packages = pgTable(
  'packages',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    gameId: uuid('game_id')
      .notNull()
      .references(() => games.id, { onDelete: 'restrict' }),
    label: text('label').notNull(),
    unitName: text('unit_name'),
    platform: text('platform').notNull(),
    region: text('region').notNull(),
    fulfillmentType: fulfillmentType('fulfillment_type').notNull(),
    etaMinutes: integer('eta_minutes').notNull(),
    regionLocked: boolean('region_locked').notNull().default(true),
    restrictions: text('restrictions'),
    priceMode: priceMode('price_mode').notNull().default('fixed'),
    priceIrr: bigint('price_irr', { mode: 'bigint' }),
    usdCents: bigint('usd_cents', { mode: 'bigint' }),
    dollarName: text('dollar_name'),
    profitPercentBp: integer('profit_percent_bp'),
    profitFixedIrr: bigint('profit_fixed_irr', { mode: 'bigint' }),
    tag: packageTag('tag').notNull().default('none'),
    note: text('note'),
    /** Admin sale switch («موجود»). */
    available: boolean('available').notNull().default(true),
    /** Admin asked to sell it; only accepted while the compliance gate passes. */
    listed: boolean('listed').notNull().default(false),
    lowStockThreshold: integer('low_stock_threshold').notNull().default(5),
    sort: integer('sort').notNull().default(0),
    /** BIXY-03: the sku_prices row behind price_irr, and the rate series that price depends on (null = no FX). */
    skuPriceId: uuid('sku_price_id'),
    fxSeriesId: uuid('fx_series_id'),
    /** BIXY-04 (PRD §5.3): verification at any price (at least L2), a minimum KYC level and a risk flag. */
    kycAlwaysRequired: boolean('kyc_always_required').notNull().default(false),
    kycMinLevel: smallint('kyc_min_level').notNull().default(0),
    kycHighRisk: boolean('kyc_high_risk').notNull().default(false),
    createdAt: createdAt(),
    updatedAt: tz('updated_at').notNull().defaultNow(),
  },
  (t) => [
    index('packages_game_idx').on(t.gameId),
    check('packages_price_nonneg', sql`${t.priceIrr} is null or ${t.priceIrr} >= 0`),
    check('packages_kyc_min_level', sql`${t.kycMinLevel} between 0 and 3`),
  ],
)

/** PRD product_fulfillment_fields: the identifiers a package's order form asks for. */
export const orderFields = pgTable(
  'order_fields',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    gameId: uuid('game_id')
      .notNull()
      .references(() => games.id, { onDelete: 'cascade' }),
    key: text('key').notNull(),
    label: text('label').notNull(),
    type: fieldType('type').notNull(),
    required: boolean('required').notNull().default(true),
    help: text('help'),
    minLength: integer('min_length'),
    maxLength: integer('max_length'),
    options: text('options').array().notNull().default(sql`'{}'::text[]`),
    /** null = all packages of the game. */
    packageIds: uuid('package_ids').array(),
    sort: integer('sort').notNull().default(0),
  },
  (t) => [uniqueIndex('order_fields_game_key_uq').on(t.gameId, t.key)],
)

export const suppliers = pgTable('suppliers', {
  id: uuid('id').primaryKey().defaultRandom(),
  name: text('name').notNull().unique(),
  kind: supplierKind('kind').notNull(),
  contactRef: text('contact_ref'),
  provenance: text('provenance').notNull(),
  status: supplierStatus('status').notNull().default('active'),
  createdBy: uuid('created_by'),
  createdAt: createdAt(),
  updatedAt: tz('updated_at').notNull().defaultNow(),
})

/** PRD publisher_policy_reviews (§18.4): documented approval per package; the newest approved one applies. */
export const policyReviews = pgTable(
  'publisher_policy_reviews',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    packageId: uuid('package_id')
      .notNull()
      .references(() => packages.id, { onDelete: 'restrict' }),
    supplierId: uuid('supplier_id')
      .notNull()
      .references(() => suppliers.id, { onDelete: 'restrict' }),
    publisherTermsRef: text('publisher_terms_ref').notNull(),
    evidenceRef: text('evidence_ref').notNull(),
    supplyPath: text('supply_path').notNull(),
    fulfillmentType: fulfillmentType('fulfillment_type').notNull(),
    regions: text('regions').array().notNull(),
    platforms: text('platforms').array().notNull(),
    pspCategoryAccepted: boolean('psp_category_accepted').notNull(),
    pspRef: text('psp_ref'),
    restrictions: text('restrictions'),
    reviewDueAt: tz('review_due_at').notNull(),
    status: reviewStatus('status').notNull().default('pending'),
    submittedBy: uuid('submitted_by').notNull(),
    submittedAt: tz('submitted_at').notNull().defaultNow(),
    decidedBy: uuid('decided_by'),
    decidedAt: tz('decided_at'),
    decisionNote: text('decision_note'),
  },
  (t) => [index('policy_reviews_package_idx').on(t.packageId, t.status)],
)

/** PRD supplier_purchase_batches. Money in minor units of `currency`: US cents or rial. */
export const supplierBatches = pgTable(
  'supplier_batches',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    packageId: uuid('package_id')
      .notNull()
      .references(() => packages.id, { onDelete: 'restrict' }),
    supplierId: uuid('supplier_id')
      .notNull()
      .references(() => suppliers.id, { onDelete: 'restrict' }),
    currency: procurementCurrency('currency').notNull(),
    amountPaidMinor: bigint('amount_paid_minor', { mode: 'bigint' }).notNull(),
    feesMinor: bigint('fees_minor', { mode: 'bigint' }).notNull().default(sql`0`),
    unitsReceived: integer('units_received').notNull(),
    unitsAvailable: integer('units_available').notNull(),
    unitsReserved: integer('units_reserved').notNull().default(0),
    /** USD batches: IRR per USD at cost recognition (informational; BIXY-03 owns the rates). */
    usdIrrRate: numeric('usd_irr_rate', { precision: 14, scale: 4 }),
    invoiceRef: text('invoice_ref').notNull(),
    region: text('region').notNull(),
    purchasedAt: tz('purchased_at').notNull(),
    expiresAt: tz('expires_at'),
    createdBy: uuid('created_by').notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    index('supplier_batches_package_idx').on(t.packageId, t.purchasedAt),
    check('supplier_batches_amounts', sql`${t.amountPaidMinor} >= 0 and ${t.feesMinor} >= 0 and ${t.unitsReceived} > 0`),
    check(
      'supplier_batches_counts',
      sql`${t.unitsAvailable} >= 0 and ${t.unitsReserved} >= 0 and ${t.unitsAvailable} + ${t.unitsReserved} <= ${t.unitsReceived}`,
    ),
  ],
)

/** Code vault: redeemable codes, AES-256-GCM (code_enc) + keyed hash for duplicates. Never returned by list APIs. */
export const inventoryUnits = pgTable(
  'inventory_units',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    packageId: uuid('package_id')
      .notNull()
      .references(() => packages.id, { onDelete: 'restrict' }),
    batchId: uuid('batch_id')
      .notNull()
      .references(() => supplierBatches.id, { onDelete: 'restrict' }),
    codeEnc: text('code_enc').notNull(),
    codeHash: text('code_hash').notNull(),
    status: unitStatus('status').notNull().default('available'),
    holdId: uuid('hold_id'),
    createdAt: createdAt(),
    updatedAt: tz('updated_at').notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('inventory_units_code_uq').on(t.packageId, t.codeHash),
    index('inventory_units_pkg_status_idx').on(t.packageId, t.status),
  ],
)

/** PRD inventory_reservations: a hold takes units off sale until released or consumed (dispatch is BIXY-05). */
export const inventoryHolds = pgTable(
  'inventory_holds',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    holdId: uuid('hold_id').notNull(),
    packageId: uuid('package_id')
      .notNull()
      .references(() => packages.id, { onDelete: 'restrict' }),
    batchId: uuid('batch_id')
      .notNull()
      .references(() => supplierBatches.id, { onDelete: 'restrict' }),
    quantity: integer('quantity').notNull(),
    status: holdStatus('status').notNull().default('held'),
    expiresAt: tz('expires_at').notNull(),
    createdAt: createdAt(),
  },
  (t) => [index('inventory_holds_hold_idx').on(t.holdId), check('inventory_holds_qty', sql`${t.quantity} > 0`)],
)

// ---- BIXY-03 pricing: named USD→IRR rate series, versioned rules, publications, SKU price history, quotes ----

export const fxMethod = pgEnum('fx_method', ['manual', 'service'])
export const rateStatus = pgEnum('fx_rate_status', ['pending_approval', 'scheduled', 'published', 'rejected'])
export const pricingMode = pgEnum('pricing_mode', ['FX_BASED', 'BULK_COST', 'FIXED_IRR', 'CUSTOM_FORMULA'])
export const ruleStatus = pgEnum('pricing_rule_status', ['active', 'pending_approval', 'rejected'])
export const skuPriceStatus = pgEnum('sku_price_status', ['ok', 'blocked'])

/** A named USD→IRR rate («دلار عمومی», «دلار پابجی» …; client voice V-01). PRD §6.2 rate = one series. */
export const fxSeries = pgTable('fx_series', {
  id: uuid('id').primaryKey().defaultRandom(),
  name: text('name').notNull().unique(),
  method: fxMethod('method').notNull().default('manual'),
  staleAfterHours: integer('stale_after_hours').notNull().default(24),
  /** Stale rate pauses checkout of its packages (PRD §6.2 optional auto-pause; off by default, D2). */
  pauseWhenStale: boolean('pause_when_stale').notNull().default(false),
  /** A change at least this large (bp of the current rate) needs a second person. */
  approvalThresholdBp: integer('approval_threshold_bp').notNull().default(1000),
  createdBy: uuid('created_by').notNull(),
  createdAt: createdAt(),
})

/** Immutable rate versions (value columns guarded by a trigger; only the status columns move). */
export const fxRateVersions = pgTable(
  'fx_rate_versions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    seriesId: uuid('series_id')
      .notNull()
      .references(() => fxSeries.id, { onDelete: 'restrict' }),
    version: integer('version').notNull(),
    /** IRR per 1 USD (unit is fixed: IRR/USD). */
    rateIrr: numeric('rate_irr', { precision: 20, scale: 4 }).notNull(),
    reason: text('reason').notNull(),
    source: text('source'),
    rollbackOf: uuid('rollback_of'),
    status: rateStatus('status').notNull(),
    effectiveAt: tz('effective_at'),
    proposedBy: uuid('proposed_by').notNull(),
    approvedBy: uuid('approved_by'),
    decidedAt: tz('decided_at'),
    decisionNote: text('decision_note'),
    publishedAt: tz('published_at'),
    publicationId: uuid('publication_id'),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex('fx_rate_versions_series_version_uq').on(t.seriesId, t.version),
    index('fx_rate_versions_published_idx').on(t.seriesId, t.publishedAt),
    check('fx_rate_versions_positive', sql`${t.rateIrr} > 0`),
  ],
)

/** Versioned pricing rules: a game default or a package override (PRD pricing_profiles / pricing_rules). Immutable. */
export const pricingRules = pgTable(
  'pricing_rules',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    gameId: uuid('game_id').references(() => games.id, { onDelete: 'restrict' }),
    packageId: uuid('package_id').references(() => packages.id, { onDelete: 'restrict' }),
    version: integer('version').notNull(),
    mode: pricingMode('mode').notNull(),
    fxSeriesId: uuid('fx_series_id').references(() => fxSeries.id, { onDelete: 'restrict' }),
    params: jsonb('params').$type<Record<string, unknown>>().notNull(),
    reason: text('reason').notNull(),
    expiresAt: tz('expires_at'),
    status: ruleStatus('status').notNull().default('active'),
    /** Below-floor authorisation by a second person (`settings`). */
    approvedBy: uuid('approved_by'),
    decidedAt: tz('decided_at'),
    createdBy: uuid('created_by'),
    createdAt: createdAt(),
  },
  (t) => [
    index('pricing_rules_package_idx').on(t.packageId, t.version),
    index('pricing_rules_game_idx').on(t.gameId, t.version),
    check('pricing_rules_scope', sql`(${t.gameId} is null) <> (${t.packageId} is null)`),
  ],
)

/** One reprice run (rate publish, rule change, cost change, schedule): PRD price_publications + job status. */
export const pricePublications = pgTable('price_publications', {
  id: uuid('id').primaryKey().defaultRandom(),
  kind: text('kind').notNull(),
  status: text('status').notNull().default('running'),
  fxRateVersionId: uuid('fx_rate_version_id'),
  ruleId: uuid('rule_id'),
  reason: text('reason'),
  changedCount: integer('changed_count').notNull().default(0),
  unchangedCount: integer('unchanged_count').notNull().default(0),
  blockedCount: integer('blocked_count').notNull().default(0),
  actorUserId: uuid('actor_user_id'),
  createdAt: createdAt(),
  finishedAt: tz('finished_at'),
})

/** Immutable price history per package (PRD sku_prices): enough inputs to reconstruct every quoted price. */
export const skuPrices = pgTable(
  'sku_prices',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    publicationId: uuid('publication_id')
      .notNull()
      .references(() => pricePublications.id, { onDelete: 'restrict' }),
    packageId: uuid('package_id')
      .notNull()
      .references(() => packages.id, { onDelete: 'restrict' }),
    ruleId: uuid('rule_id'),
    fxRateVersionId: uuid('fx_rate_version_id'),
    status: skuPriceStatus('status').notNull(),
    priceIrr: bigint('price_irr', { mode: 'bigint' }),
    previousIrr: bigint('previous_irr', { mode: 'bigint' }),
    error: text('error'),
    marginBp: integer('margin_bp'),
    inputs: jsonb('inputs').$type<Record<string, unknown>>().notNull(),
    createdAt: createdAt(),
  },
  (t) => [index('sku_prices_package_idx').on(t.packageId, t.createdAt), check('sku_prices_price_nonneg', sql`${t.priceIrr} is null or ${t.priceIrr} > 0`)],
)

/** Immutable checkout quote snapshot (PRD §3.3); only confirmed_at may be set later. */
export const priceQuotes = pgTable(
  'price_quotes',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    currency: text('currency').notNull().default('IRR'),
    lines: jsonb('lines').$type<Record<string, unknown>[]>().notNull(),
    subtotalIrr: bigint('subtotal_irr', { mode: 'bigint' }).notNull(),
    feesIrr: bigint('fees_irr', { mode: 'bigint' }).notNull(),
    taxIrr: bigint('tax_irr', { mode: 'bigint' }).notNull(),
    totalIrr: bigint('total_irr', { mode: 'bigint' }).notNull(),
    expiresAt: tz('expires_at').notNull(),
    previousQuoteId: uuid('previous_quote_id'),
    requiresConfirmation: boolean('requires_confirmation').notNull().default(false),
    confirmedAt: tz('confirmed_at'),
    /** HMAC of the canonical content: a changed row no longer verifies. */
    signature: text('signature').notNull(),
    createdAt: createdAt(),
  },
  (t) => [index('price_quotes_user_idx').on(t.userId, t.createdAt)],
)

// ---- BIXY-04 KYC: versioned policies, verification requests, reviewer decisions, risk flags, exceptions ------

/** One immutable policy version (PRD kyc_rule_sets): levels, limits settings and outage mode; the latest applies. */
export const kycRuleSets = pgTable('kyc_rule_sets', {
  id: uuid('id').primaryKey().defaultRandom(),
  version: integer('version').notNull().unique(),
  levels: jsonb('levels').$type<unknown[]>().notNull(),
  limits: jsonb('limits').$type<Record<string, unknown>>().notNull(),
  outage: text('outage').notNull(),
  note: text('note').notNull(),
  createdBy: uuid('created_by').notNull(),
  createdAt: createdAt(),
})

/** Immutable rules of a version (custom rules and the ones the limits settings generate). */
export const kycRules = pgTable(
  'kyc_rules',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    ruleSetId: uuid('rule_set_id')
      .notNull()
      .references(() => kycRuleSets.id, { onDelete: 'restrict' }),
    key: text('key').notNull(),
    origin: text('origin').notNull(),
    name: text('name').notNull(),
    enabled: boolean('enabled').notNull(),
    priority: integer('priority').notNull(),
    scope: jsonb('scope').$type<{ gameIds: string[]; packageIds: string[] }>().notNull(),
    effectiveFrom: tz('effective_from'),
    effectiveTo: tz('effective_to'),
    operator: text('operator').notNull(),
    conditions: jsonb('conditions').$type<unknown[]>().notNull(),
    requiredLevel: smallint('required_level').notNull(),
    action: text('action').notNull(),
    mandatory: boolean('mandatory').notNull(),
    message: text('message').notNull(),
  },
  (t) => [uniqueIndex('kyc_rules_set_key_uq').on(t.ruleSetId, t.key)],
)

/** The customer's verification state, apart from `users` (PRD §10). No national code, only its keyed hash and last 4. */
export const kycProfiles = pgTable(
  'kyc_profiles',
  {
    userId: uuid('user_id')
      .primaryKey()
      .references(() => users.id, { onDelete: 'restrict' }),
    level: smallint('level').notNull().default(1),
    source: text('source').notNull(),
    providerRef: text('provider_ref'),
    nationalCodeHash: text('national_code_hash'),
    nationalCodeLast4: text('national_code_last4'),
    verifiedAt: tz('verified_at'),
    updatedBy: uuid('updated_by'),
    updatedAt: tz('updated_at').notNull().defaultNow(),
  },
  (t) => [
    index('kyc_profiles_code_hash_idx').on(t.nationalCodeHash),
    // One identity backs at most one verified account (also enforced in the service, with a flag for the reviewer).
    uniqueIndex('kyc_profiles_identity_uq').on(t.nationalCodeHash).where(sql`${t.level} >= 2 and ${t.nationalCodeHash} is not null`),
    check('kyc_profiles_level', sql`${t.level} between 0 and 3`),
  ],
)

export const kycRequests = pgTable(
  'kyc_requests',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    level: smallint('level').notNull(),
    status: text('status').notNull(),
    /** D11 «نتیجه بررسی»: provider | manual | provider_error. */
    source: text('source').notNull(),
    provider: text('provider'),
    providerResult: text('provider_result'),
    providerRef: text('provider_ref'),
    nationalCodeHash: text('national_code_hash'),
    nationalCodeLast4: text('national_code_last4'),
    consentVersion: text('consent_version').notNull(),
    consentAt: tz('consent_at').notNull(),
    evaluationId: uuid('evaluation_id'),
    note: text('note'),
    reasonId: text('reason_id'),
    message: text('message'),
    decidedBy: uuid('decided_by'),
    decidedAt: tz('decided_at'),
    appealOf: uuid('appeal_of'),
    createdAt: createdAt(),
    updatedAt: tz('updated_at').notNull().defaultNow(),
  },
  (t) => [
    index('kyc_requests_user_idx').on(t.userId, t.createdAt),
    index('kyc_requests_status_idx').on(t.status, t.createdAt),
    uniqueIndex('kyc_requests_provider_ref_uq').on(t.providerRef),
    uniqueIndex('kyc_requests_appeal_uq').on(t.appealOf),
    // One open request per customer.
    uniqueIndex('kyc_requests_open_uq').on(t.userId).where(sql`${t.status} in ('provider_pending', 'manual_review')`),
  ],
)

/** Sensitive material kept apart and only while the request is open (deleted at the decision). AES-256-GCM. */
export const kycIdentityVault = pgTable('kyc_identity_vault', {
  requestId: uuid('request_id')
    .primaryKey()
    .references(() => kycRequests.id, { onDelete: 'cascade' }),
  nationalCodeEnc: text('national_code_enc').notNull(),
  createdAt: createdAt(),
})

/** Append-only reviewer decisions (PRD review_decisions). */
export const kycReviewDecisions = pgTable('kyc_review_decisions', {
  id: uuid('id').primaryKey().defaultRandom(),
  requestId: uuid('request_id')
    .notNull()
    .references(() => kycRequests.id, { onDelete: 'restrict' }),
  reviewerId: uuid('reviewer_id').notNull(),
  decision: text('decision').notNull(),
  reasonId: text('reason_id'),
  message: text('message'),
  createdAt: createdAt(),
})

/** Immutable checkout gate decisions: matched rule ids/versions, amounts and the context snapshot (PRD kyc_evaluations). */
export const kycEvaluations = pgTable(
  'kyc_evaluations',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    quoteId: uuid('quote_id'),
    ruleSetId: uuid('rule_set_id'),
    ruleSetVersion: integer('rule_set_version').notNull(),
    outcome: text('outcome').notNull(),
    currentLevel: smallint('current_level').notNull(),
    requiredLevel: smallint('required_level').notNull(),
    decision: jsonb('decision').$type<Record<string, unknown>>().notNull(),
    snapshot: jsonb('snapshot').$type<Record<string, unknown>>().notNull(),
    createdAt: createdAt(),
  },
  (t) => [index('kyc_evaluations_user_idx').on(t.userId, t.createdAt), index('kyc_evaluations_quote_idx').on(t.quoteId)],
)

/**
 * Spend the policy counts (rolling windows, account total): one row per order the order workflow commits through
 * the gate (BIXY-05 voids it when the order is cancelled unpaid). Unique per quote, so a re-check never double counts.
 */
export const kycExposures = pgTable(
  'kyc_exposures',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    quoteId: uuid('quote_id').notNull().unique(),
    evaluationId: uuid('evaluation_id').notNull(),
    amountIrr: bigint('amount_irr', { mode: 'bigint' }).notNull(),
    createdAt: createdAt(),
    voidedAt: tz('voided_at'),
  },
  (t) => [index('kyc_exposures_user_idx').on(t.userId, t.createdAt), check('kyc_exposures_amount', sql`${t.amountIrr} >= 0`)],
)

export const riskFlags = pgTable(
  'risk_flags',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    kind: text('kind').notNull(),
    note: text('note').notNull(),
    /** null = raised by the system (provider mismatch, duplicate identity). */
    raisedBy: uuid('raised_by'),
    createdAt: createdAt(),
    resolvedAt: tz('resolved_at'),
    resolvedBy: uuid('resolved_by'),
    resolutionNote: text('resolution_note'),
  },
  (t) => [index('risk_flags_user_idx').on(t.userId, t.resolvedAt)],
)

/** Reviewed, time-limited exceptions; never waive a mandatory rule or a product requirement. */
export const kycExceptions = pgTable(
  'kyc_exceptions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    ruleKey: text('rule_key'),
    reason: text('reason').notNull(),
    grantedBy: uuid('granted_by').notNull(),
    createdAt: createdAt(),
    expiresAt: tz('expires_at').notNull(),
    revokedAt: tz('revoked_at'),
    revokedBy: uuid('revoked_by'),
  },
  (t) => [index('kyc_exceptions_user_idx').on(t.userId, t.expiresAt)],
)

/** Provider callback event ids already processed (replay protection). */
export const kycProviderEvents = pgTable('kyc_provider_events', {
  eventId: text('event_id').primaryKey(),
  provider: text('provider').notNull(),
  requestId: uuid('request_id'),
  receivedAt: tz('received_at').notNull().defaultNow(),
})

// ---- BIXY-05 cart, orders, payments, fulfilment, refunds, wallet, notifications --------------------------------

export const orderStatus = pgEnum('order_status', ORDER_STATUSES)
export const lineStatus = pgEnum('order_line_status', LINE_STATUSES)
export const paymentStatus = pgEnum('payment_status', PAYMENT_STATUSES)

/** The customer's cart: one row = one package for one game account (identifiers checked on the server). */
export const cartLines = pgTable(
  'cart_lines',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    packageId: uuid('package_id')
      .notNull()
      .references(() => packages.id, { onDelete: 'cascade' }),
    quantity: integer('quantity').notNull().default(1),
    fields: jsonb('fields').$type<Record<string, string>>().notNull().default({}),
    createdAt: createdAt(),
    updatedAt: tz('updated_at').notNull().defaultNow(),
  },
  (t) => [index('cart_lines_user_idx').on(t.userId, t.createdAt), check('cart_lines_qty', sql`${t.quantity} between 1 and 10`)],
)

/** PRD orders: the quote snapshot, the KYC decision it was paid under and the payment deadline (= the stock hold). */
export const orders = pgTable(
  'orders',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    number: bigint('number', { mode: 'number' }).generatedAlwaysAsIdentity({ startWith: 1001 }).notNull().unique(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    status: orderStatus('status').notNull(),
    /** One order per quote (idempotent checkout). */
    quoteId: uuid('quote_id')
      .notNull()
      .unique()
      .references(() => priceQuotes.id, { onDelete: 'restrict' }),
    kycEvaluationId: uuid('kyc_evaluation_id').notNull(),
    requiredLevel: smallint('required_level').notNull(),
    currency: text('currency').notNull().default('IRR'),
    subtotalIrr: bigint('subtotal_irr', { mode: 'bigint' }).notNull(),
    feesIrr: bigint('fees_irr', { mode: 'bigint' }).notNull(),
    taxIrr: bigint('tax_irr', { mode: 'bigint' }).notNull(),
    totalIrr: bigint('total_irr', { mode: 'bigint' }).notNull(),
    quoteSnapshot: jsonb('quote_snapshot').$type<Record<string, unknown>>().notNull(),
    /** Fulfilment paused: payer_mismatch or wallet_risk (verification releases) or dispute (finance releases). */
    holdReason: text('hold_reason'),
    /** Payment deadline: the stock hold (or, for a KYC-held order, the quote) expires then. */
    expiresAt: tz('expires_at'),
    paidAt: tz('paid_at'),
    createdAt: createdAt(),
    updatedAt: tz('updated_at').notNull().defaultNow(),
  },
  (t) => [
    index('orders_user_idx').on(t.userId, t.createdAt),
    index('orders_status_idx').on(t.status, t.createdAt),
    uniqueIndex('orders_open_unpaid_uq').on(t.userId).where(sql`${t.status} in ('KYC_REQUIRED', 'REVIEW_REQUIRED', 'PAYMENT_PENDING', 'PAYMENT_FAILED')`),
    check('orders_amounts', sql`${t.totalIrr} >= 0 and ${t.totalIrr} = ${t.subtotalIrr} + ${t.feesIrr} + ${t.taxIrr}`),
  ],
)

/**
 * PRD order_lines, which are also the fulfilment jobs (one job per line: status, assignee, attempts, ETA, alarm).
 * Prices, SKU price, publication, rule and FX version are copied from the quote line and never change.
 */
export const orderLines = pgTable(
  'order_lines',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    orderId: uuid('order_id')
      .notNull()
      .references(() => orders.id, { onDelete: 'restrict' }),
    lineNo: integer('line_no').notNull(),
    packageId: uuid('package_id')
      .notNull()
      .references(() => packages.id, { onDelete: 'restrict' }),
    gameName: text('game_name').notNull(),
    label: text('label').notNull(),
    fulfillmentType: fulfillmentType('fulfillment_type').notNull(),
    quantity: integer('quantity').notNull(),
    unitPriceIrr: bigint('unit_price_irr', { mode: 'bigint' }).notNull(),
    lineTotalIrr: bigint('line_total_irr', { mode: 'bigint' }).notNull(),
    skuPriceId: uuid('sku_price_id').notNull(),
    publicationId: uuid('publication_id').notNull(),
    ruleId: uuid('rule_id'),
    fxRateVersionId: uuid('fx_rate_version_id'),
    /** Minimum identifiers of the fulfilment method ([{ key, label, value }]); «رمز» is never accepted. */
    fields: jsonb('fields').$type<{ key: string; label: string; value: string }[]>().notNull(),
    cartLineId: uuid('cart_line_id'),
    holdId: uuid('hold_id'),
    status: lineStatus('status').notNull().default('awaiting_payment'),
    assigneeId: uuid('assignee_id'),
    attempts: integer('attempts').notNull().default(0),
    lastError: text('last_error'),
    etaAt: tz('eta_at'),
    alertedAt: tz('alerted_at'),
    updatedAt: tz('updated_at').notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('order_lines_no_uq').on(t.orderId, t.lineNo),
    index('order_lines_status_idx').on(t.status),
    check('order_lines_amounts', sql`${t.quantity} between 1 and 10 and ${t.unitPriceIrr} > 0 and ${t.lineTotalIrr} = ${t.unitPriceIrr} * ${t.quantity}`),
  ],
)

/** Structured, append-only order history (customer timeline + audit). */
export const orderEvents = pgTable(
  'order_events',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    orderId: uuid('order_id')
      .notNull()
      .references(() => orders.id, { onDelete: 'restrict' }),
    lineId: uuid('line_id'),
    kind: text('kind').notNull(),
    fromStatus: text('from_status'),
    toStatus: text('to_status'),
    actorUserId: uuid('actor_user_id'),
    note: text('note'),
    customerVisible: boolean('customer_visible').notNull().default(true),
    metadata: jsonb('metadata').$type<Record<string, unknown>>().notNull().default({}),
    createdAt: createdAt(),
  },
  (t) => [index('order_events_order_idx').on(t.orderId, t.createdAt)],
)

/**
 * PRD payments (attempts): one live attempt per order; merchant ref and provider refs are unique. `amount_irr` goes
 * through the provider, `wallet_irr` is the wallet share, taken only when the payment settles. A row pays either an
 * order or a wallet top-up (`topup_user_id`).
 */
export const payments = pgTable(
  'payments',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    orderId: uuid('order_id').references(() => orders.id, { onDelete: 'restrict' }),
    topupUserId: uuid('topup_user_id').references(() => users.id, { onDelete: 'restrict' }),
    provider: text('provider').notNull(),
    status: paymentStatus('status').notNull().default('created'),
    amountIrr: bigint('amount_irr', { mode: 'bigint' }).notNull(),
    walletIrr: bigint('wallet_irr', { mode: 'bigint' }).notNull().default(sql`0`),
    currency: text('currency').notNull().default('IRR'),
    merchantRef: text('merchant_ref').notNull().unique(),
    authority: text('authority').unique(),
    providerTxnId: text('provider_txn_id').unique(),
    feeIrr: bigint('fee_irr', { mode: 'bigint' }),
    failureReason: text('failure_reason'),
    correlationId: uuid('correlation_id').notNull().defaultRandom(),
    verifiedAt: tz('verified_at'),
    createdAt: createdAt(),
    updatedAt: tz('updated_at').notNull().defaultNow(),
  },
  (t) => [
    index('payments_order_idx').on(t.orderId),
    index('payments_status_idx').on(t.status, t.updatedAt),
    uniqueIndex('payments_live_uq').on(t.orderId).where(sql`${t.status} in ('created', 'pending', 'unknown')`),
    check('payments_amount', sql`${t.amountIrr} >= 0 and ${t.walletIrr} >= 0 and ${t.amountIrr} + ${t.walletIrr} > 0`),
    check('payments_target', sql`(${t.orderId} is null) <> (${t.topupUserId} is null)`),
  ],
)

/** PRD payment_events + reconciliation_events: callbacks (unique provider event id), verifications, reconciliations. */
export const paymentEvents = pgTable(
  'payment_events',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    paymentId: uuid('payment_id'),
    provider: text('provider').notNull(),
    eventId: text('event_id'),
    kind: text('kind').notNull(),
    result: text('result'),
    detail: jsonb('detail').$type<Record<string, unknown>>().notNull().default({}),
    actorUserId: uuid('actor_user_id'),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex('payment_events_event_uq').on(t.provider, t.eventId), index('payment_events_payment_idx').on(t.paymentId, t.createdAt)],
)

/** PRD deliveries: at most one per line (a line is never delivered twice); evidence is staff-only. */
export const deliveries = pgTable('deliveries', {
  id: uuid('id').primaryKey().defaultRandom(),
  lineId: uuid('line_id')
    .notNull()
    .unique()
    .references(() => orderLines.id, { onDelete: 'restrict' }),
  kind: text('kind').notNull(),
  unitIds: uuid('unit_ids').array().notNull().default(sql`'{}'::uuid[]`),
  evidence: jsonb('evidence').$type<Record<string, unknown>>().notNull(),
  deliveredBy: uuid('delivered_by'),
  createdAt: createdAt(),
  /** Code lines: when the buyer saw the codes (shown once). */
  disclosedAt: tz('disclosed_at'),
})

/** PRD refunds: requested by staff (or the system for a late payment), decided by a different finance person. */
export const refunds = pgTable(
  'refunds',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    orderId: uuid('order_id')
      .notNull()
      .references(() => orders.id, { onDelete: 'restrict' }),
    lineId: uuid('line_id'),
    paymentId: uuid('payment_id'),
    amountIrr: bigint('amount_irr', { mode: 'bigint' }).notNull(),
    method: text('method').notNull().default('wallet'),
    reason: text('reason').notNull(),
    status: text('status').notNull().default('requested'),
    previousLineStatus: text('previous_line_status'),
    requestedBy: uuid('requested_by'),
    decidedBy: uuid('decided_by'),
    decisionNote: text('decision_note'),
    createdAt: createdAt(),
    decidedAt: tz('decided_at'),
  },
  (t) => [
    index('refunds_status_idx').on(t.status, t.createdAt),
    // One open and at most one approved refund per line / per late payment: nothing is refunded twice.
    uniqueIndex('refunds_line_open_uq').on(t.lineId).where(sql`${t.status} in ('requested', 'approved') and ${t.lineId} is not null`),
    uniqueIndex('refunds_payment_open_uq').on(t.paymentId).where(sql`${t.status} in ('requested', 'approved') and ${t.paymentId} is not null`),
    check('refunds_amount', sql`${t.amountIrr} > 0`),
  ],
)

/** Wallet ledger (DECISIONS item 9): append-only; only `done` rows count; the balance never goes below zero. */
export const walletTransactions = pgTable(
  'wallet_transactions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    kind: text('kind').notNull(),
    status: text('status').notNull().default('done'),
    amountIrr: bigint('amount_irr', { mode: 'bigint' }).notNull(),
    balanceAfterIrr: bigint('balance_after_irr', { mode: 'bigint' }).notNull(),
    refundId: uuid('refund_id').unique(),
    /** The payment that took this wallet share or topped the wallet up: at most one row per payment. */
    paymentId: uuid('payment_id').unique(),
    orderId: uuid('order_id'),
    /** Internal reason (staff only); the customer sees the kind and the amount. */
    reason: text('reason'),
    actorUserId: uuid('actor_user_id'),
    createdAt: createdAt(),
  },
  (t) => [index('wallet_tx_user_idx').on(t.userId, t.createdAt), check('wallet_tx_balance', sql`${t.balanceAfterIrr} >= 0`)],
)

/** In-app notifications, also the SMS outbox (sms_sent_at null = not sent yet). */
export const notifications = pgTable(
  'notifications',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    kind: text('kind').notNull(),
    body: text('body').notNull(),
    orderId: uuid('order_id'),
    createdAt: createdAt(),
    readAt: tz('read_at'),
    smsSentAt: tz('sms_sent_at'),
    /** BIXY-07 outbox job: tries so far, next try (exponential backoff), dead letter after the last try. */
    smsAttempts: integer('sms_attempts').notNull().default(0),
    smsNextAt: tz('sms_next_at'),
    smsDeadAt: tz('sms_dead_at'),
    smsError: text('sms_error'),
  },
  (t) => [index('notifications_user_idx').on(t.userId, t.createdAt), index('notifications_sms_idx').on(t.smsSentAt)],
)

// ---- BIXY-06 support tickets, chat links, attachments, staff alerts, canned texts ---------------------------------

export const ticketStatus = pgEnum('ticket_status', TICKET_STATUSES)
export const ticketPriority = pgEnum('ticket_priority', TICKET_PRIORITIES)

/** BixyShop-owned tickets (PRD §8, §18.5): linked to the customer, order + row (D20), payment and incident. */
export const supportTickets = pgTable(
  'support_tickets',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    /** Tracking number shown to the customer («تیکت 5001»). */
    number: bigint('number', { mode: 'number' }).generatedAlwaysAsIdentity({ startWith: 5001 }).notNull().unique(),
    /** Null for a guest (contact form or a guest chat). */
    userId: uuid('user_id').references(() => users.id, { onDelete: 'restrict' }),
    /** Guest reply address (mobile E.164 or email) and name; members are reached through their account. */
    guestContact: text('guest_contact'),
    guestName: text('guest_name'),
    /** web (account form), contact (public form), chat (live chat via the SupportAdapter). */
    channel: text('channel').notNull(),
    category: text('category').notNull(),
    subject: text('subject').notNull(),
    status: ticketStatus('status').notNull().default('OPEN'),
    priority: ticketPriority('priority').notNull().default('normal'),
    orderId: uuid('order_id').references(() => orders.id, { onDelete: 'restrict' }),
    rowNo: integer('row_no'),
    paymentId: uuid('payment_id'),
    /** Staff-only incident reference (order_events id of an incident.* event). */
    incidentEventId: uuid('incident_event_id'),
    assigneeId: uuid('assignee_id').references(() => users.id, { onDelete: 'set null' }),
    firstResponseDueAt: tz('first_response_due_at'),
    resolutionDueAt: tz('resolution_due_at'),
    firstRespondedAt: tz('first_responded_at'),
    escalatedAt: tz('escalated_at'),
    resolvedAt: tz('resolved_at'),
    closedAt: tz('closed_at'),
    lastCustomerAt: tz('last_customer_at'),
    lastStaffAt: tz('last_staff_at'),
    customerSeenAt: tz('customer_seen_at'),
    createdAt: createdAt(),
    updatedAt: tz('updated_at').notNull().defaultNow(),
  },
  (t) => [
    index('support_tickets_user_idx').on(t.userId, t.updatedAt),
    index('support_tickets_status_idx').on(t.status, t.updatedAt),
    index('support_tickets_order_idx').on(t.orderId),
    check('support_tickets_owner', sql`${t.userId} is not null or ${t.guestContact} is not null or ${t.channel} = 'chat'`),
    check('support_tickets_row', sql`${t.rowNo} is null or (${t.orderId} is not null and ${t.rowNo} >= 1)`),
  ],
)

/** Messages: customer, staff (reply or internal note), system. Chat messages keep the provider's id (replay-safe). */
export const supportMessages = pgTable(
  'support_messages',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    ticketId: uuid('ticket_id')
      .notNull()
      .references(() => supportTickets.id, { onDelete: 'restrict' }),
    author: text('author').notNull(),
    authorUserId: uuid('author_user_id'),
    /** Provider-side author name (chat agent) when the agent has no BixyShop account. */
    authorName: text('author_name'),
    internal: boolean('internal').notNull().default(false),
    body: text('body').notNull(),
    attachmentId: uuid('attachment_id'),
    source: text('source').notNull().default('web'),
    providerMessageId: text('provider_message_id'),
    createdAt: createdAt(),
  },
  (t) => [
    index('support_messages_ticket_idx').on(t.ticketId, t.createdAt),
    uniqueIndex('support_messages_provider_uq').on(t.source, t.providerMessageId).where(sql`${t.providerMessageId} is not null`),
    check('support_messages_author', sql`${t.author} in ('customer', 'staff', 'system')`),
  ],
)

/** Screenshot attachments: images only, size-limited, scanned before anyone can download them. */
export const supportAttachments = pgTable('support_attachments', {
  id: uuid('id').primaryKey().defaultRandom(),
  ticketId: uuid('ticket_id')
    .notNull()
    .references(() => supportTickets.id, { onDelete: 'restrict' }),
  uploadedBy: uuid('uploaded_by'),
  fileName: text('file_name').notNull(),
  mime: text('mime').notNull(),
  sizeBytes: integer('size_bytes').notNull(),
  sha256: text('sha256').notNull(),
  /** pending → clean | infected (only clean files are served). */
  scanStatus: text('scan_status').notNull().default('pending'),
  data: text('data_b64').notNull(),
  createdAt: createdAt(),
})

/** Live-chat conversation ↔ native ticket (PRD §10 chat_provider_links); one ticket per conversation. */
export const chatProviderLinks = pgTable(
  'chat_provider_links',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    provider: text('provider').notNull(),
    conversationId: text('conversation_id').notNull(),
    ticketId: uuid('ticket_id')
      .notNull()
      .references(() => supportTickets.id, { onDelete: 'restrict' }),
    userId: uuid('user_id'),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex('chat_provider_links_uq').on(t.provider, t.conversationId)],
)

/** Staff alerts (dashboard), one per event: the dedupe key makes a repeated event inert. Acknowledged once. */
export const supportAlerts = pgTable(
  'support_alerts',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    dedupeKey: text('dedupe_key').notNull().unique(),
    kind: text('kind').notNull(),
    ticketId: uuid('ticket_id'),
    orderId: uuid('order_id'),
    /** Staff notified (in-app + SMS fallback through the notifications outbox). */
    notified: integer('notified').notNull().default(0),
    createdAt: createdAt(),
    acknowledgedBy: uuid('acknowledged_by'),
    acknowledgedAt: tz('acknowledged_at'),
  },
  (t) => [index('support_alerts_open_idx').on(t.acknowledgedAt, t.createdAt)],
)

/** Canned replies: pending until a second colleague with `content` approves them; only approved ones are used. */
export const cannedTexts = pgTable('canned_texts', {
  id: uuid('id').primaryKey().defaultRandom(),
  title: text('title').notNull(),
  body: text('body').notNull(),
  status: text('status').notNull().default('pending'),
  createdBy: uuid('created_by').notNull(),
  approvedBy: uuid('approved_by'),
  createdAt: createdAt(),
  approvedAt: tz('approved_at'),
})

/** Reviewable settings (refund policy), changed only with `settings` and audited. */
export const appSettings = pgTable('app_settings', {
  key: text('key').primaryKey(),
  value: jsonb('value').$type<Record<string, unknown>>().notNull(),
  updatedBy: uuid('updated_by'),
  updatedAt: tz('updated_at').notNull().defaultNow(),
})

// ---- BIXY-07 operations: alerts, vendor onboarding matrix ------------------------------------------------------

/**
 * Operational alerts (stale rate, low stock, provider down, support backlog, SMS dead letter, paid not delivered):
 * one row per event through the unique dedupe key; shown on the dashboard to the staff holding `permission`.
 */
export const opsAlerts = pgTable(
  'ops_alerts',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    dedupeKey: text('dedupe_key').notNull().unique(),
    kind: text('kind').notNull(),
    severity: text('severity').notNull().default('warn'),
    permission: text('permission').notNull(),
    text: text('text').notNull(),
    subjectType: text('subject_type'),
    subjectId: text('subject_id'),
    createdAt: createdAt(),
    acknowledgedBy: uuid('acknowledged_by'),
    acknowledgedAt: tz('acknowledged_at'),
  },
  (t) => [index('ops_alerts_open_idx').on(t.acknowledgedAt, t.createdAt), check('ops_alerts_severity', sql`${t.severity} in ('info', 'warn', 'critical')`)],
)

/**
 * Vendor onboarding matrix (PRD §14 phase 0, §17): one row per candidate provider. A row counts for the launch gate
 * only when `approved` with a contract and evidence reference, an Iran end-to-end test date, and an approver who is
 * not the person who proposed it.
 */
export const vendorOnboarding = pgTable(
  'vendor_onboarding',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    kind: text('kind').notNull(),
    name: text('name').notNull(),
    status: text('status').notNull().default('candidate'),
    contractRef: text('contract_ref'),
    evidenceRef: text('evidence_ref'),
    iranE2eTestedAt: tz('iran_e2e_tested_at'),
    note: text('note'),
    proposedBy: uuid('proposed_by').notNull(),
    approvedBy: uuid('approved_by'),
    approvedAt: tz('approved_at'),
    createdAt: createdAt(),
    updatedAt: tz('updated_at').notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('vendor_onboarding_kind_name_uq').on(t.kind, t.name),
    check('vendor_onboarding_status', sql`${t.status} in ('candidate', 'evaluating', 'approved', 'rejected')`),
    check('vendor_onboarding_approved', sql`${t.status} <> 'approved' or (${t.approvedBy} is not null and ${t.approvedBy} <> ${t.proposedBy} and ${t.contractRef} is not null and ${t.evidenceRef} is not null)`),
  ],
)
