import { lt } from 'drizzle-orm'
import type { DbLike } from '../db/client'
import { otpChallenges, rateLimitCounters, smsOutbox } from '../db/schema'

export const PRUNE_AFTER_MS = 7 * 24 * 3600_000
export const PRUNE_EVERY_MS = 3600_000

/**
 * Deletes housekeeping rows older than 7 days: rate-limit windows, expired OTP challenges, mock SMS outbox.
 * audit_events are never deleted (append-only by trigger). Runs hourly inside the api process (server.ts).
 */
export async function pruneHousekeeping(db: DbLike, now = new Date()) {
  const cutoff = new Date(now.getTime() - PRUNE_AFTER_MS)
  const counters = await db.delete(rateLimitCounters).where(lt(rateLimitCounters.windowStart, cutoff)).returning({ w: rateLimitCounters.windowStart })
  const challenges = await db.delete(otpChallenges).where(lt(otpChallenges.expiresAt, cutoff)).returning({ id: otpChallenges.id })
  const sms = await db.delete(smsOutbox).where(lt(smsOutbox.createdAt, cutoff)).returning({ id: smsOutbox.id })
  return { rateLimitCounters: counters.length, otpChallenges: challenges.length, smsOutbox: sms.length }
}
