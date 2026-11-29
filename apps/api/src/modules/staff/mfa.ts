import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto'
import { and, eq, isNull, lt, or } from 'drizzle-orm'
import { generateSecret, generateURI, verify } from 'otplib'
import { maskPhone } from '@bixyshop/shared'
import type { DbLike } from '../../db/client'
import { rateLimitCounters, staffMfa } from '../../db/schema'
import { AppError } from '../../core/errors'
import { hitRateLimit } from '../../core/rate-limit'
import { writeAudit } from '../../core/audit'

/** TOTP 30 s / 6 digits / SHA-1 (authenticator-app defaults); ±30 s = ±1 step. */
const TOLERANCE_SECONDS = 30
/** 5 wrong codes per 15 min per user → 429 (enroll confirm and verify share the budget). */
export const MFA_FAILURE_LIMIT = { limit: 5, windowSeconds: 15 * 60 }
const failKey = (userId: string) => `mfa:fail:${userId}`

// AES-256-GCM, bound to the user id as AAD so a row can't be copied to another user. Format: v1.<base64url(iv|tag|ct)>
export function encryptSecret(keyB64: string, userId: string, secret: string): string {
  const iv = randomBytes(12)
  const c = createCipheriv('aes-256-gcm', Buffer.from(keyB64, 'base64'), iv).setAAD(Buffer.from(userId))
  const ct = Buffer.concat([c.update(secret, 'utf8'), c.final()])
  return `v1.${Buffer.concat([iv, c.getAuthTag(), ct]).toString('base64url')}`
}

export function decryptSecret(keyB64: string, userId: string, enc: string): string {
  if (!enc.startsWith('v1.')) throw new Error('unknown MFA secret format')
  const raw = Buffer.from(enc.slice(3), 'base64url')
  const d = createDecipheriv('aes-256-gcm', Buffer.from(keyB64, 'base64'), raw.subarray(0, 12)).setAAD(Buffer.from(userId))
  d.setAuthTag(raw.subarray(12, 28))
  return Buffer.concat([d.update(raw.subarray(28)), d.final()]).toString('utf8')
}

/** Returns the matched time step, or null (wrong code, outside ±1 step, or step already used). */
export async function matchTotp(secret: string, code: string, lastUsedStep: number | null, nowMs = Date.now()): Promise<number | null> {
  const r = await verify({
    secret,
    token: code,
    epoch: Math.floor(nowMs / 1000),
    epochTolerance: TOLERANCE_SECONDS,
    ...(lastUsedStep != null ? { afterTimeStep: lastUsedStep } : {}),
  })
  return r.valid && 'timeStep' in r ? r.timeStep : null
}

/** Starts (or restarts, while unconfirmed) enrollment. The base32 secret is returned once and stored only encrypted. */
export async function startEnrollment(db: DbLike, keyB64: string, user: { id: string; phoneE164: string }) {
  const [row] = await db.select({ enrolledAt: staffMfa.enrolledAt }).from(staffMfa).where(eq(staffMfa.userId, user.id))
  if (row?.enrolledAt) throw new AppError('MFA_ALREADY_ENROLLED')
  const secretBase32 = generateSecret()
  const totpSecretEnc = encryptSecret(keyB64, user.id, secretBase32)
  await db
    .insert(staffMfa)
    .values({ userId: user.id, totpSecretEnc })
    .onConflictDoUpdate({ target: staffMfa.userId, set: { totpSecretEnc, enrolledAt: null, lastUsedStep: null } })
  const otpauthUrl = generateURI({ issuer: 'BixyShop', label: maskPhone(user.phoneE164), secret: secretBase32 })
  return { otpauthUrl, secretBase32 }
}

async function recentFailures(db: DbLike, userId: string, nowMs: number) {
  const windowMs = MFA_FAILURE_LIMIT.windowSeconds * 1000
  const windowStart = new Date(Math.floor(nowMs / windowMs) * windowMs) // same fixed window as hitRateLimit
  const [row] = await db
    .select({ count: rateLimitCounters.count })
    .from(rateLimitCounters)
    .where(and(eq(rateLimitCounters.key, failKey(userId)), eq(rateLimitCounters.windowStart, windowStart)))
  return { count: row?.count ?? 0, retryAfter: Math.max(1, Math.ceil((windowStart.getTime() + windowMs - nowMs) / 1000)) }
}

/**
 * Checks a TOTP code for `mode` ('confirm' = pending enrollment, 'verify' = enrolled).
 * Throttled before checking; the used step is claimed atomically so a code can't be replayed, even concurrently.
 */
export async function checkCode(
  db: DbLike,
  keyB64: string,
  ctx: { userId: string; ipHash: string | null },
  code: string,
  mode: 'confirm' | 'verify',
  nowMs = Date.now(),
): Promise<void> {
  const [row] = await db.select().from(staffMfa).where(eq(staffMfa.userId, ctx.userId))
  if (mode === 'confirm' && row?.enrolledAt) throw new AppError('MFA_ALREADY_ENROLLED')
  if (!row || (mode === 'verify' && !row.enrolledAt)) throw new AppError('MFA_NOT_ENROLLED')

  const fails = await recentFailures(db, ctx.userId, nowMs)
  if (fails.count >= MFA_FAILURE_LIMIT.limit) {
    await writeAudit(db, { actorUserId: ctx.userId, action: 'auth.rate_limited', targetType: 'user', targetId: ctx.userId, metadata: { scope: 'mfa', mode }, ipHash: ctx.ipHash })
    throw new AppError('RATE_LIMITED', { retryAfter: fails.retryAfter })
  }

  const step = await matchTotp(decryptSecret(keyB64, ctx.userId, row.totpSecretEnc), code, row.lastUsedStep, nowMs)
  const claimed =
    step != null &&
    (
      await db
        .update(staffMfa)
        .set({ lastUsedStep: step, ...(mode === 'confirm' ? { enrolledAt: new Date(nowMs) } : {}) })
        .where(and(eq(staffMfa.userId, ctx.userId), or(isNull(staffMfa.lastUsedStep), lt(staffMfa.lastUsedStep, step))))
        .returning({ userId: staffMfa.userId })
    ).length > 0

  if (!claimed) {
    await hitRateLimit(db, failKey(ctx.userId), MFA_FAILURE_LIMIT, new Date(nowMs))
    await writeAudit(db, { actorUserId: ctx.userId, action: 'auth.mfa.verify.failure', targetType: 'user', targetId: ctx.userId, metadata: { mode }, ipHash: ctx.ipHash })
    throw new AppError('MFA_INVALID')
  }
}
