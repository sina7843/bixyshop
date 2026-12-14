import { randomInt, randomUUID } from 'node:crypto'
import { and, desc, eq, gt, inArray, isNull, lt, ne, sql } from 'drizzle-orm'
import type { FastifyInstance, FastifyRequest } from 'fastify'
import { devSmsInboxQuery, otpRequestBody, otpVerifyBody, type SessionUser } from '@bixyshop/shared'
import { writeAudit } from '../../core/audit'
import { clearSessionCookies, setSessionCookies } from '../../core/cookies'
import { hmacHex, safeEqual } from '../../core/crypto'
import { csrfTokenFor } from '../../core/csrf'
import { AppError } from '../../core/errors'
import { hitRateLimit, isFirstRejection, refundRateLimit, type RateLimitResult } from '../../core/rate-limit'
import { loadSession, revokeSession, rotateSession, type SessionContext } from '../../core/sessions'
import { otpChallenges, rateLimitCounters, smsOutbox, userRoles, users } from '../../db/schema'

/** Wrong guesses allowed per challenge (every verify call spends one). */
export const OTP_MAX_ATTEMPTS = 5
const HOUR = 3600
/** Sends per phone per requester (IP hash) per hour: one requester can't lock a phone out for everyone (F-03). */
const PHONE_REQUESTER_HOURLY_LIMIT = 5
/** Looser phone-only ceiling across all requesters. */
const PHONE_HOURLY_LIMIT = 10
const IP_HOURLY_LIMIT = 20
/** otp/verify calls per IP hash per 10 minutes (F-05): bounds guessing and audit growth. */
export const VERIFY_IP_LIMIT = { limit: 30, windowSeconds: 600 }
/** Wrong OTP codes per phone in a rolling 24 h before the phone's sign-in is locked for 24 h (F-06). */
export const OTP_DAILY_FAILURE_LIMIT = 15
const DAY_MS = 24 * 3600_000
const lockKey = (phone: string) => `otp:lock:${phone}`
/** Live challenges kept per phone: a newer request doesn't kill a code the owner already received. */
export const OTP_LIVE_CHALLENGES = 3
/** Wrong dev-inbox PINs per IP per 10 minutes (successes are refunded). */
export const DEV_INBOX_PIN_LIMIT = { limit: 10, windowSeconds: 600 }

export function toSessionUser(s: SessionContext): SessionUser {
  const u = s.user
  return {
    id: u.id,
    phone: u.phoneE164,
    displayName: u.displayName,
    roles: u.roles,
    permissions: u.permissions,
    isStaff: u.isStaff,
    mfaVerified: s.mfaVerifiedAt != null,
    mfaEnrolled: u.mfaEnrolled,
  }
}

const otpHash = (pepper: string, challengeId: string, code: string) => hmacHex(pepper, `${challengeId}:${code}`)

/** Persian SMS text; digits stay Latin so phone keyboards can autofill the code. */
const otpSmsText = (code: string) => `کد ورود بیکسی‌شاپ: ${code}\nاین کد را به هیچ‌کس ندهید.`

export async function authRoutes(app: FastifyInstance): Promise<void> {
  const { config, db } = app

  /** Audits the first rejection of a window (one row per key per window), then throws 429 RATE_LIMITED. */
  async function rejectLimited(req: FastifyRequest, key: string, r: RateLimitResult, phone: string | null): Promise<never> {
    if (isFirstRejection(r)) {
      await writeAudit(db, { action: 'auth.rate_limited', targetType: phone ? 'phone' : null, metadata: { ...(phone ? { phone } : {}), scope: key.split(':')[1] }, ipHash: req.ipHash })
    }
    throw new AppError('RATE_LIMITED', { retryAfter: r.retryAfter })
  }

  /** Rate-limit hit that also records the lockout in the audit log. */
  async function limit(req: FastifyRequest, key: string, opts: { limit: number; windowSeconds: number }, phone: string | null, now: Date) {
    const r = await hitRateLimit(db, key, opts, now)
    if (!r.allowed) await rejectLimited(req, key, r, phone)
  }

  /** Seconds left on the phone's 24 h sign-in lock, or 0. The lock is a rate_limit_counters row started at lock time. */
  async function phoneLockLeft(phone: string, now: Date): Promise<number> {
    const [row] = await db
      .select({ at: rateLimitCounters.windowStart })
      .from(rateLimitCounters)
      .where(and(eq(rateLimitCounters.key, lockKey(phone)), gt(rateLimitCounters.windowStart, new Date(now.getTime() - DAY_MS))))
      .orderBy(desc(rateLimitCounters.windowStart))
      .limit(1)
    return row ? Math.max(1, Math.ceil((row.at.getTime() + DAY_MS - now.getTime()) / 1000)) : 0
  }
  async function assertPhoneUnlocked(phone: string, now: Date) {
    const left = await phoneLockLeft(phone, now)
    if (left) throw new AppError('RATE_LIMITED', { retryAfter: left })
  }

  // Identical response for known and unknown numbers: users are never looked up here.
  app.post('/api/auth/otp/request', async (req, reply) => {
    const { phone } = otpRequestBody.parse(req.body)
    const now = new Date()

    await limit(req, `otp:ip:${req.ipHash ?? 'none'}`, { limit: IP_HOURLY_LIMIT, windowSeconds: HOUR }, phone, now)
    await assertPhoneUnlocked(phone, now)

    const challengeId = randomUUID()
    const code = String(randomInt(0, 10 ** config.OTP_LENGTH)).padStart(config.OTP_LENGTH, '0')
    // One transaction per phone at a time (F-14): resend-wait check, send caps and insert can't interleave, so
    // parallel requests yield one challenge and retryAfter for the rest. Rejections are returned, not thrown,
    // so the counter hits commit; audits and errors follow after the commit.
    const outcome = await db.transaction(async (tx) => {
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${'otp:' + phone}))`)
      const [last] = await tx
        .select({ createdAt: otpChallenges.createdAt })
        .from(otpChallenges)
        .where(eq(otpChallenges.phoneE164, phone))
        .orderBy(desc(otpChallenges.createdAt))
        .limit(1)
      const waitMs = last ? last.createdAt.getTime() + config.OTP_RESEND_SECONDS * 1000 - now.getTime() : 0
      if (waitMs > 0) return { kind: 'wait' as const, retryAfter: Math.ceil(waitMs / 1000) }

      for (const [key, opts] of [
        [`otp:phoneip:${phone}:${req.ipHash ?? 'none'}`, { limit: PHONE_REQUESTER_HOURLY_LIMIT, windowSeconds: HOUR }],
        [`otp:phone:${phone}`, { limit: PHONE_HOURLY_LIMIT, windowSeconds: HOUR }],
      ] as const) {
        const r = await hitRateLimit(tx, key, opts, now)
        if (!r.allowed) return { kind: 'limited' as const, key, r }
      }
      // Global SMS budget: refuse new sends over it.
      const budget = await hitRateLimit(tx, 'sms:budget', { limit: config.SMS_HOURLY_BUDGET, windowSeconds: HOUR }, now)
      if (!budget.allowed) return { kind: 'budget' as const, r: budget }

      // Up to OTP_LIVE_CHALLENGES stay usable (each within its own expiry): older live ones beyond that expire now.
      const live = tx
        .select({ id: otpChallenges.id })
        .from(otpChallenges)
        .where(and(eq(otpChallenges.phoneE164, phone), isNull(otpChallenges.consumedAt), gt(otpChallenges.expiresAt, now)))
        .orderBy(desc(otpChallenges.createdAt))
        .offset(OTP_LIVE_CHALLENGES - 1)
      await tx.update(otpChallenges).set({ expiresAt: now }).where(inArray(otpChallenges.id, live))
      await tx.insert(otpChallenges).values({
        id: challengeId,
        phoneE164: phone,
        codeHash: otpHash(config.OTP_PEPPER, challengeId, code),
        expiresAt: new Date(now.getTime() + config.OTP_TTL_SECONDS * 1000),
        ipHash: req.ipHash,
        createdAt: now,
      })
      return { kind: 'ok' as const }
    })
    if (outcome.kind === 'wait') throw new AppError('RATE_LIMITED', { retryAfter: outcome.retryAfter })
    if (outcome.kind === 'limited') await rejectLimited(req, outcome.key, outcome.r, phone)
    if (outcome.kind === 'budget') {
      // One error log per hour: the first rejection of the window.
      if (isFirstRejection(outcome.r)) req.log.error({ budget: config.SMS_HOURLY_BUDGET }, 'SMS hourly budget exhausted; refusing OTP sends')
      throw new AppError('RATE_LIMITED', { retryAfter: outcome.r.retryAfter })
    }
    await app.sms.send({ phoneE164: phone, template: 'otp_login', body: otpSmsText(code) })

    return reply.status(202).send({
      challengeId,
      expiresIn: config.OTP_TTL_SECONDS,
      resendIn: config.OTP_RESEND_SECONDS,
      length: config.OTP_LENGTH,
    })
  })

  app.post('/api/auth/otp/verify', async (req, reply) => {
    const { challengeId, phone, code } = otpVerifyBody.parse(req.body)
    const now = new Date()
    await limit(req, `otp:verifyip:${req.ipHash ?? 'none'}`, VERIFY_IP_LIMIT, null, now)
    await assertPhoneUnlocked(phone, now)
    const fail = async (errorCode: 'OTP_INVALID' | 'OTP_EXPIRED' | 'OTP_USED' | 'USER_BLOCKED', details?: unknown) => {
      await writeAudit(db, { action: 'auth.login.failure', targetType: 'phone', metadata: { phone, reason: errorCode }, ipHash: req.ipHash })
      return new AppError(errorCode, details === undefined ? {} : { details })
    }

    // Spend one attempt atomically; the WHERE clause rejects dead, used and foreign-phone challenges.
    const [ch] = await db
      .update(otpChallenges)
      .set({ attempts: sql`${otpChallenges.attempts} + 1` })
      .where(
        and(
          eq(otpChallenges.id, challengeId),
          eq(otpChallenges.phoneE164, phone),
          isNull(otpChallenges.consumedAt),
          gt(otpChallenges.expiresAt, now),
          lt(otpChallenges.attempts, OTP_MAX_ATTEMPTS),
        ),
      )
      .returning()
    if (!ch) {
      const [row] = await db
        .select()
        .from(otpChallenges)
        .where(and(eq(otpChallenges.id, challengeId), eq(otpChallenges.phoneE164, phone)))
      if (!row) {
        // Unknown (or foreign-phone) challenge id: same answer, but no audit row, so random ids can't grow the table.
        req.log.debug({ reason: 'unknown_challenge' }, 'otp verify rejected')
        throw new AppError('OTP_INVALID')
      }
      if (row.consumedAt) throw await fail('OTP_USED')
      throw await fail('OTP_EXPIRED')
    }

    if (!safeEqual(otpHash(config.OTP_PEPPER, ch.id, code), ch.codeHash)) {
      const err = await fail('OTP_INVALID', { attemptsLeft: OTP_MAX_ATTEMPTS - ch.attempts })
      // Rolling 24 h wrong-code count for the phone: every attempt spent minus the successful ones.
      const [{ failures } = { failures: 0 }] = await db
        .select({ failures: sql<number>`(coalesce(sum(${otpChallenges.attempts}), 0) - count(${otpChallenges.consumedAt}))::int` })
        .from(otpChallenges)
        .where(and(eq(otpChallenges.phoneE164, phone), gt(otpChallenges.createdAt, new Date(now.getTime() - DAY_MS))))
      if (failures >= OTP_DAILY_FAILURE_LIMIT && !(await phoneLockLeft(phone, now))) {
        // ponytail: two concurrent 15th failures may both write a lock row (harmless duplicate audit row).
        await db.insert(rateLimitCounters).values({ key: lockKey(phone), windowStart: now, count: 1 }).onConflictDoNothing()
        await writeAudit(db, { action: 'auth.otp.locked', targetType: 'phone', metadata: { phone, failures, hours: 24 }, ipHash: req.ipHash })
        throw new AppError('RATE_LIMITED', { retryAfter: DAY_MS / 1000 })
      }
      throw err
    }

    // Single use: only one concurrent verify can flip consumed_at.
    const [consumed] = await db
      .update(otpChallenges)
      .set({ consumedAt: now })
      .where(and(eq(otpChallenges.id, ch.id), isNull(otpChallenges.consumedAt)))
      .returning({ id: otpChallenges.id })
    if (!consumed) throw await fail('OTP_USED')

    const { user, isNew } = await db.transaction(async (tx) => {
      const [created] = await tx.insert(users).values({ phoneE164: phone }).onConflictDoNothing().returning()
      if (created) {
        await tx.insert(userRoles).values({ userId: created.id, role: 'customer' })
        return { user: created, isNew: true }
      }
      const [existing] = await tx.select().from(users).where(eq(users.phoneE164, phone))
      return { user: existing!, isNew: false }
    })
    if (user.status !== 'active') throw await fail('USER_BLOCKED')

    const roles = (await db.select({ role: userRoles.role }).from(userRoles).where(eq(userRoles.userId, user.id))).map((r) => r.role)
    const kind = roles.some((r) => r !== 'customer') ? 'staff' : 'customer'
    const { token, id } = await rotateSession(db, req.session?.id, {
      userId: user.id,
      kind,
      ipHash: req.ipHash,
      userAgent: req.headers['user-agent'] ?? null,
    })
    const session = (await loadSession(db, token))!
    const csrfToken = csrfTokenFor(config.SESSION_SECRET, id)
    setSessionCookies(reply, config, token, csrfToken, kind)
    await writeAudit(db, {
      actorUserId: user.id,
      action: 'auth.login.success',
      targetType: 'user',
      targetId: user.id,
      metadata: { phone, kind, newUser: isNew },
      ipHash: req.ipHash,
    })
    return { user: toSessionUser(session), csrfToken, mfaRequired: kind === 'staff' }
  })

  app.get('/api/auth/me', async (req) => ({
    user: req.session ? toSessionUser(req.session) : null,
    csrfToken: req.session ? csrfTokenFor(config.SESSION_SECRET, req.session.id) : null,
  }))

  // CSRF is enforced by the global guard whenever a session cookie is present.
  app.post('/api/auth/logout', async (req, reply) => {
    if (req.session) {
      await revokeSession(db, req.session.id)
      await writeAudit(db, { actorUserId: req.session.user.id, action: 'auth.logout', targetType: 'user', targetId: req.session.user.id, ipHash: req.ipHash })
    }
    clearSessionCookies(reply, config)
    return { ok: true }
  })

  // Dev/test only: the mock SMS "phone". Not registered at all otherwise; wrong or missing PIN looks like 404
  // (audited; 10 wrong per IP per 10 minutes, then 429). Staff phones are refused unless DEV_INBOX_ALLOW_STAFF.
  if (config.NODE_ENV !== 'production' && config.DEV_INBOX_ENABLED && config.MOCK_INBOX_PIN) {
    const pin = config.MOCK_INBOX_PIN
    app.get('/api/dev/sms-inbox', async (req) => {
      // Counted before the compare and refunded on success, so only wrong PINs spend the per-IP budget.
      const now = new Date()
      const key = `devinbox:pin:${req.ipHash ?? 'none'}`
      await limit(req, key, DEV_INBOX_PIN_LIMIT, null, now)
      const header = req.headers['x-mock-inbox-pin']
      if (typeof header !== 'string' || !safeEqual(header, pin)) {
        await writeAudit(db, { action: 'dev_inbox.pin.failure', metadata: {}, ipHash: req.ipHash })
        throw new AppError('NOT_FOUND')
      }
      await refundRateLimit(db, key, DEV_INBOX_PIN_LIMIT, now)
      const { phone } = devSmsInboxQuery.parse(req.query)
      if (!config.DEV_INBOX_ALLOW_STAFF) {
        const [staff] = await db
          .select({ id: users.id })
          .from(users)
          .innerJoin(userRoles, eq(userRoles.userId, users.id))
          .where(and(eq(users.phoneE164, phone), ne(userRoles.role, 'customer')))
          .limit(1)
        if (staff) {
          await writeAudit(db, { action: 'dev_inbox.staff.refused', targetType: 'user', targetId: staff.id, metadata: {}, ipHash: req.ipHash })
          throw new AppError('FORBIDDEN')
        }
      }
      const [m] = await db
        .select()
        .from(smsOutbox)
        .where(eq(smsOutbox.phoneE164, phone))
        .orderBy(desc(smsOutbox.createdAt))
        .limit(1)
      return { message: m ? { phone: m.phoneE164, template: m.template, body: m.body, createdAt: m.createdAt.toISOString() } : null }
    })
  }
}
