import { and, eq, sql } from 'drizzle-orm'
import type { DbLike } from '../db/client'
import { rateLimitCounters } from '../db/schema'
import { AppError } from './errors'

export interface RateLimitResult {
  allowed: boolean
  count: number
  limit: number
  /** Seconds until the current window ends. */
  retryAfter: number
}

const windowOf = (now: Date, opts: { windowSeconds: number }) =>
  new Date(Math.floor(now.getTime() / (opts.windowSeconds * 1000)) * opts.windowSeconds * 1000)

/** True only for the first rejected hit of a window, so a flood writes one audit row, not one per request. */
export const isFirstRejection = (r: RateLimitResult) => r.count === r.limit + 1

/**
 * Gives one hit back (same key and same `now` window as the hit). For failure-only budgets: hit before
 * checking the code/PIN (so concurrent guesses can't all pass a read), then refund on success.
 */
export async function refundRateLimit(db: DbLike, key: string, opts: { windowSeconds: number }, now = new Date()): Promise<void> {
  await db
    .update(rateLimitCounters)
    .set({ count: sql`greatest(${rateLimitCounters.count} - 1, 0)` })
    .where(and(eq(rateLimitCounters.key, key), eq(rateLimitCounters.windowStart, windowOf(now, opts))))
}

/**
 * Fixed-window counter on rate_limit_counters; one atomic upsert per hit, so concurrent requests can't overshoot.
 * Every hit counts, including rejected ones.
 * ponytail: old windows are never deleted; add a periodic `DELETE … WHERE window_start < now() - interval '1 day'` when the table grows.
 */
export async function hitRateLimit(
  db: DbLike,
  key: string,
  opts: { limit: number; windowSeconds: number },
  now = new Date(),
): Promise<RateLimitResult> {
  const windowMs = opts.windowSeconds * 1000
  const windowStart = windowOf(now, opts)
  const [row] = await db
    .insert(rateLimitCounters)
    .values({ key, windowStart, count: 1 })
    .onConflictDoUpdate({
      target: [rateLimitCounters.key, rateLimitCounters.windowStart],
      set: { count: sql`${rateLimitCounters.count} + 1` },
    })
    .returning({ count: rateLimitCounters.count })
  const count = row!.count
  const retryAfter = Math.max(1, Math.ceil((windowStart.getTime() + windowMs - now.getTime()) / 1000))
  return { allowed: count <= opts.limit, count, limit: opts.limit, retryAfter }
}

/** Throws 429 RATE_LIMITED (with retryAfter) when over the limit. */
export async function enforceRateLimit(
  db: DbLike,
  key: string,
  opts: { limit: number; windowSeconds: number },
  now = new Date(),
): Promise<RateLimitResult> {
  const r = await hitRateLimit(db, key, opts, now)
  if (!r.allowed) throw new AppError('RATE_LIMITED', { retryAfter: r.retryAfter })
  return r
}
