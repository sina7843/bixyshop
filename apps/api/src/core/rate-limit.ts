import { sql } from 'drizzle-orm'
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
  const windowStart = new Date(Math.floor(now.getTime() / windowMs) * windowMs)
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
