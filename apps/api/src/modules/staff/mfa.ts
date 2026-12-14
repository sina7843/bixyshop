import { createCipheriv, createDecipheriv, randomBytes, randomInt } from 'node:crypto'
import { and, eq, gt, isNull, lt, or } from 'drizzle-orm'
import { generateSecret, generateURI, verify } from 'otplib'
import { maskPhone } from '@bixyshop/shared'
import type { DbLike } from '../../db/client'
import { mfaEnrollmentCodes, staffMfa } from '../../db/schema'
import { AppError } from '../../core/errors'
import { safeEqual, sha256Hex } from '../../core/crypto'
import { hitRateLimit, isFirstRejection, refundRateLimit } from '../../core/rate-limit'
import { writeAudit } from '../../core/audit'

/** TOTP 30 s / 6 digits / SHA-1 (authenticator-app defaults); ±30 s = ±1 step. */
const TOLERANCE_SECONDS = 30
/** 5 wrong codes per 15 min per user → 429 (enroll confirm and verify share the budget). */
export const MFA_FAILURE_LIMIT = { limit: 5, windowSeconds: 15 * 60 }
const failKey = (userId: string) => `mfa:fail:${userId}`
/** A pending (unconfirmed) secret can't be replaced for this long, so a second enroll/start can't silently swap it. */
export const MFA_PENDING_MS = 10 * 60_000
export const ENROLLMENT_CODE_TTL_MS = 24 * 3600_000
const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789' // no 0/O, 1/I/L

/**
 * Issues (or replaces) the user's one-time enrollment code: 12 chars (~59 bits), valid 24 h, stored as SHA-256.
 * Returned once; the caller (CLI) prints it for the operator to hand over.
 */
export async function issueEnrollmentCode(db: DbLike, userId: string, now = new Date()): Promise<string> {
  const code = Array.from({ length: 12 }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join('')
  const row = { codeHash: sha256Hex(code), expiresAt: new Date(now.getTime() + ENROLLMENT_CODE_TTL_MS), usedAt: null, createdAt: now }
  await db.insert(mfaEnrollmentCodes).values({ userId, ...row }).onConflictDoUpdate({ target: mfaEnrollmentCodes.userId, set: row })
  return code
}

/** Spends one attempt of the shared MFA failure budget (counted before the check, refunded on success). */
async function spendAttempt(db: DbLike, ctx: { userId: string; ipHash: string | null }, now: Date, mode: string) {
  const r = await hitRateLimit(db, failKey(ctx.userId), MFA_FAILURE_LIMIT, now)
  if (r.allowed) return
  if (isFirstRejection(r)) {
    await writeAudit(db, { actorUserId: ctx.userId, action: 'auth.rate_limited', targetType: 'user', targetId: ctx.userId, metadata: { scope: 'mfa', mode }, ipHash: ctx.ipHash })
  }
  throw new AppError('RATE_LIMITED', { retryAfter: r.retryAfter })
}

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

/**
 * Starts (or, after MFA_PENDING_MS, restarts) enrollment. Needs a live one-time enrollment code (F-02); the code is
 * marked used when the enrollment is confirmed. The base32 secret is returned once and stored only encrypted.
 */
export async function startEnrollment(
  db: DbLike,
  keyB64: string,
  user: { id: string; phoneE164: string },
  enrollmentCode: string | undefined,
  ipHash: string | null = null,
  now = new Date(),
) {
  const [row] = await db.select({ enrolledAt: staffMfa.enrolledAt }).from(staffMfa).where(eq(staffMfa.userId, user.id))
  if (row?.enrolledAt) throw new AppError('MFA_ALREADY_ENROLLED')
  const refuse = async (reason: 'pending' | 'code_invalid', errorCode: 'MFA_ENROLL_PENDING' | 'MFA_ENROLL_CODE_INVALID') => {
    await writeAudit(db, { actorUserId: user.id, action: 'auth.mfa.enroll.refused', targetType: 'user', targetId: user.id, metadata: { reason }, ipHash })
    return new AppError(errorCode)
  }

  await spendAttempt(db, { userId: user.id, ipHash }, now, 'enroll')
  const [stored] = await db
    .select({ codeHash: mfaEnrollmentCodes.codeHash })
    .from(mfaEnrollmentCodes)
    .where(and(eq(mfaEnrollmentCodes.userId, user.id), isNull(mfaEnrollmentCodes.usedAt), gt(mfaEnrollmentCodes.expiresAt, now)))
  const given = enrollmentCode?.toUpperCase().replace(/[\s-]/g, '')
  if (!stored || !given || !safeEqual(sha256Hex(given), stored.codeHash)) throw await refuse('code_invalid', 'MFA_ENROLL_CODE_INVALID')
  await refundRateLimit(db, failKey(user.id), MFA_FAILURE_LIMIT, now)

  const secretBase32 = generateSecret()
  const totpSecretEnc = encryptSecret(keyB64, user.id, secretBase32)
  // Atomic: only a missing row, or a pending one older than MFA_PENDING_MS, gets a new secret.
  const written = await db
    .insert(staffMfa)
    .values({ userId: user.id, totpSecretEnc, startedAt: now })
    .onConflictDoUpdate({
      target: staffMfa.userId,
      set: { totpSecretEnc, enrolledAt: null, lastUsedStep: null, startedAt: now },
      setWhere: and(isNull(staffMfa.enrolledAt), lt(staffMfa.startedAt, new Date(now.getTime() - MFA_PENDING_MS))),
    })
    .returning({ userId: staffMfa.userId })
  if (!written.length) throw await refuse('pending', 'MFA_ENROLL_PENDING')
  const otpauthUrl = generateURI({ issuer: 'BixyShop', label: maskPhone(user.phoneE164), secret: secretBase32 })
  return { otpauthUrl, secretBase32 }
}

/**
 * Checks a TOTP code for `mode` ('confirm' = pending enrollment, 'verify' = enrolled).
 * Every attempt is counted atomically before the code is checked (and refunded on success), so concurrent
 * guesses can't slip past the limit; the used step is claimed atomically so a code can't be replayed.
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

  const now = new Date(nowMs)
  await spendAttempt(db, ctx, now, mode)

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

  if (claimed) {
    if (mode === 'confirm') {
      await db.update(mfaEnrollmentCodes).set({ usedAt: now }).where(and(eq(mfaEnrollmentCodes.userId, ctx.userId), isNull(mfaEnrollmentCodes.usedAt)))
    }
    return refundRateLimit(db, failKey(ctx.userId), MFA_FAILURE_LIMIT, now) // only failures spend the budget
  }
  await writeAudit(db, { actorUserId: ctx.userId, action: 'auth.mfa.verify.failure', targetType: 'user', targetId: ctx.userId, metadata: { mode }, ipHash: ctx.ipHash })
  throw new AppError('MFA_INVALID')
}
