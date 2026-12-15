import type { FastifyInstance } from 'fastify'
import type { Role } from '@bixyshop/shared'
import { buildApp } from '../src/app'
import { loadConfig, type Config } from '../src/config'
import { SESSION_COOKIE } from '../src/core/cookies'
import { csrfTokenFor } from '../src/core/csrf'
import { createSession, type SessionKind } from '../src/core/sessions'
import { userRoles, users } from '../src/db/schema'
import { testDb } from './setup'

export { testDb }

/** Config from the vitest env block, with optional overrides. */
export const testConfig = (overrides: Record<string, string> = {}): Config => loadConfig({ ...process.env, ...overrides })

/** Not yet ready, so tests can still add routes; `app.inject` readies it. Close it in afterAll. */
export async function makeApp(overrides: Record<string, string> = {}): Promise<FastifyInstance> {
  return buildApp(testConfig(overrides), { db: testDb })
}

let phoneSeq = 0
export async function createUser(roles: Role[] = ['customer'], opts: { displayName?: string; status?: 'active' | 'blocked' } = {}) {
  const phone = `+98912${String(1000000 + ++phoneSeq).slice(-7)}`
  const [user] = await testDb
    .insert(users)
    .values({ phoneE164: phone, displayName: opts.displayName ?? null, status: opts.status ?? 'active' })
    .returning()
  if (roles.length) await testDb.insert(userRoles).values(roles.map((role) => ({ userId: user!.id, role })))
  return user!
}

/**
 * Creates a user + session and returns ready-to-use request headers (cookie + CSRF + Origin).
 * Staff default to a staff session with MFA verified; pass mfa: false to test the MFA gate.
 */
export async function loginAs(roles: Role[] = ['customer'], opts: { kind?: SessionKind; mfa?: boolean } = {}) {
  const user = await createUser(roles)
  const isStaff = roles.some((r) => r !== 'customer')
  const kind = opts.kind ?? (isStaff ? 'staff' : 'customer')
  const mfa = opts.mfa ?? isStaff
  const session = await createSession(testDb, { userId: user.id, kind, mfaVerifiedAt: mfa ? new Date() : null })
  const csrf = csrfTokenFor(process.env.SESSION_SECRET!, session.id)
  return {
    user,
    session,
    csrf,
    headers: { cookie: `${SESSION_COOKIE}=${session.token}; bx_csrf=${csrf}`, 'x-csrf-token': csrf, origin: process.env.PUBLIC_ORIGIN! },
  }
}
