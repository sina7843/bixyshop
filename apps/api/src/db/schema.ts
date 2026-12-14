import { bigint, index, integer, jsonb, pgEnum, pgTable, primaryKey, text, timestamp, uuid } from 'drizzle-orm/pg-core'
import { ROLES } from '@bixyshop/shared'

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
