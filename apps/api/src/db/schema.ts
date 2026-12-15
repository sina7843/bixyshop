import { sql } from 'drizzle-orm'
import { bigint, boolean, check, index, integer, jsonb, numeric, pgEnum, pgTable, primaryKey, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core'
import { FULFILLMENT_TYPES, GAME_STATUSES, PACKAGE_TAGS, ROLES, STORED_FIELD_TYPES } from '@bixyshop/shared'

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
    createdAt: createdAt(),
    updatedAt: tz('updated_at').notNull().defaultNow(),
  },
  (t) => [index('packages_game_idx').on(t.gameId), check('packages_price_nonneg', sql`${t.priceIrr} is null or ${t.priceIrr} >= 0`)],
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
