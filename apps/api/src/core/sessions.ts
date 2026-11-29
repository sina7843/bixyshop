import { and, eq, isNull } from 'drizzle-orm'
import { hasStaffRole, permissionsFor, type Permission, type Role } from '@bixyshop/shared'
import type { Db, DbLike } from '../db/client'
import { sessions, staffMfa, userRoles, users } from '../db/schema'
import { randomToken, sha256Hex } from './crypto'

export type SessionKind = 'customer' | 'staff'

const MIN = 60_000
const DAY = 24 * 60 * MIN
export const SESSION_POLICY: Record<SessionKind, { idleMs: number; absoluteMs: number }> = {
  customer: { idleMs: 7 * DAY, absoluteMs: 30 * DAY },
  staff: { idleMs: 30 * MIN, absoluteMs: 12 * 60 * MIN },
}

/** Don't write last_seen on every request. */
const TOUCH_INTERVAL_MS = 60_000

export interface SessionContext {
  id: string
  kind: SessionKind
  mfaVerifiedAt: Date | null
  idleExpiresAt: Date
  absoluteExpiresAt: Date
  user: {
    id: string
    phoneE164: string
    displayName: string | null
    roles: Role[]
    permissions: Permission[]
    isStaff: boolean
    mfaEnrolled: boolean
  }
}

export interface CreateSessionInput {
  userId: string
  kind: SessionKind
  ipHash?: string | null
  userAgent?: string | null
  mfaVerifiedAt?: Date | null
}

/** Returns the raw token (cookie value, never stored) and the stored id (SHA-256 of the token). */
export async function createSession(db: DbLike, input: CreateSessionInput, now = new Date()) {
  const token = randomToken()
  const id = sha256Hex(token)
  const policy = SESSION_POLICY[input.kind]
  const absoluteExpiresAt = new Date(now.getTime() + policy.absoluteMs)
  const idleExpiresAt = new Date(Math.min(now.getTime() + policy.idleMs, absoluteExpiresAt.getTime()))
  await db.insert(sessions).values({
    id,
    userId: input.userId,
    kind: input.kind,
    mfaVerifiedAt: input.mfaVerifiedAt ?? null,
    createdAt: now,
    lastSeenAt: now,
    idleExpiresAt,
    absoluteExpiresAt,
    ipHash: input.ipHash ?? null,
    userAgent: input.userAgent?.slice(0, 300) ?? null,
  })
  return { token, id, idleExpiresAt, absoluteExpiresAt }
}

export async function revokeSession(db: DbLike, id: string, now = new Date()): Promise<void> {
  await db.update(sessions).set({ revokedAt: now }).where(and(eq(sessions.id, id), isNull(sessions.revokedAt)))
}

export async function revokeAllUserSessions(db: DbLike, userId: string, now = new Date()): Promise<void> {
  await db.update(sessions).set({ revokedAt: now }).where(and(eq(sessions.userId, userId), isNull(sessions.revokedAt)))
}

/**
 * Revokes `oldId` (if any) and issues a fresh token — call on login and on privilege change (MFA verified).
 * `kind` and `mfaVerifiedAt` come from the input, not the old session.
 */
export async function rotateSession(db: Db, oldId: string | null | undefined, input: CreateSessionInput, now = new Date()) {
  return db.transaction(async (tx) => {
    if (oldId) await revokeSession(tx, oldId, now)
    return createSession(tx, input, now)
  })
}

/** Slides the idle expiry (never past the absolute expiry). */
export async function touchSession(db: DbLike, s: { id: string; kind: SessionKind; absoluteExpiresAt: Date }, now = new Date()) {
  const idleExpiresAt = new Date(Math.min(now.getTime() + SESSION_POLICY[s.kind].idleMs, s.absoluteExpiresAt.getTime()))
  await db.update(sessions).set({ lastSeenAt: now, idleExpiresAt }).where(eq(sessions.id, s.id))
  return idleExpiresAt
}

export async function markSessionMfaVerified(db: DbLike, id: string, now = new Date()): Promise<void> {
  await db.update(sessions).set({ mfaVerifiedAt: now }).where(eq(sessions.id, id))
}

/** Resolves a raw cookie token to a live session (not revoked, not idle/absolute expired, user active), touching it. */
export async function loadSession(db: DbLike, token: string | undefined, now = new Date()): Promise<SessionContext | null> {
  if (!token || token.length > 128) return null
  const id = sha256Hex(token)
  const [row] = await db
    .select({ s: sessions, u: users, mfaEnrolledAt: staffMfa.enrolledAt })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .leftJoin(staffMfa, eq(staffMfa.userId, sessions.userId))
    .where(eq(sessions.id, id))
    .limit(1)
  if (!row) return null
  const { s, u } = row
  const t = now.getTime()
  if (s.revokedAt || s.idleExpiresAt.getTime() <= t || s.absoluteExpiresAt.getTime() <= t || u.status !== 'active') return null

  const roles = (await db.select({ role: userRoles.role }).from(userRoles).where(eq(userRoles.userId, u.id))).map((r) => r.role)

  let idleExpiresAt = s.idleExpiresAt
  if (t - s.lastSeenAt.getTime() >= TOUCH_INTERVAL_MS) idleExpiresAt = await touchSession(db, s, now)

  return {
    id: s.id,
    kind: s.kind,
    mfaVerifiedAt: s.mfaVerifiedAt,
    idleExpiresAt,
    absoluteExpiresAt: s.absoluteExpiresAt,
    user: {
      id: u.id,
      phoneE164: u.phoneE164,
      displayName: u.displayName,
      roles,
      permissions: permissionsFor(roles),
      isStaff: hasStaffRole(roles),
      mfaEnrolled: row.mfaEnrolledAt != null,
    },
  }
}
