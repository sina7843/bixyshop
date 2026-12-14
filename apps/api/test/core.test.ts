import { readFileSync } from 'node:fs'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { eq, sql } from 'drizzle-orm'
import { z } from 'zod'
import type { FastifyInstance } from 'fastify'
import { otpRequestBody } from '@bixyshop/shared'
import { loadConfig } from '../src/config'
import { writeAudit } from '../src/core/audit'
import { requirePermission, requireStaff, requireAuth } from '../src/core/auth-hooks'
import { hashIp, ipKey, sha256Hex } from '../src/core/crypto'
import { csrfTokenFor } from '../src/core/csrf'
import { AppError } from '../src/core/errors'
import { hitRateLimit, enforceRateLimit } from '../src/core/rate-limit'
import { LOG_REDACT_PATHS, logCensor, loggableError, redact } from '../src/core/redact'
import { pino } from 'pino'
import { createSession, loadSession, revokeSession, rotateSession, SESSION_POLICY } from '../src/core/sessions'
import { MockSmsProvider } from '../src/core/sms'
import { createDb, setAppRolePassword } from '../src/db/client'
import { auditEvents, providerHealth, sessions, smsOutbox, users } from '../src/db/schema'
import { createUser, loginAs, makeApp, testConfig, testDb } from './helpers'

let app: FastifyInstance
beforeAll(async () => {
  app = await makeApp()
  // Test-only routes exercising the shared plumbing.
  app.post('/t/echo', async (req) => ({ ok: true, user: req.session?.user.id ?? null }))
  app.post('/t/zod', async (req) => otpRequestBody.extend({ n: z.number() }).parse(req.body))
  app.get('/t/boom', async () => {
    throw new Error('secret internals')
  })
  app.get('/t/auth', { preHandler: requireAuth }, async () => ({ ok: true }))
  app.get('/t/staff', { preHandler: requireStaff }, async () => ({ ok: true }))
  app.get('/t/settings', { preHandler: requirePermission('settings') }, async () => ({ ok: true }))
  app.get('/t/limited', async () => {
    throw new AppError('RATE_LIMITED', { retryAfter: 42 })
  })
})
afterAll(async () => app.close())

describe('sessions', () => {
  it('stores only the SHA-256 of the token, with per-kind expiry', async () => {
    const user = await createUser()
    const now = new Date('2026-01-01T00:00:00Z')
    const s = await createSession(testDb, { userId: user.id, kind: 'staff' }, now)
    expect(s.token).toMatch(/^[A-Za-z0-9_-]{43}$/)
    const [row] = await testDb.select().from(sessions).where(eq(sessions.id, sha256Hex(s.token)))
    expect(row).toBeDefined()
    expect(row!.id).not.toBe(s.token)
    expect(row!.idleExpiresAt.getTime() - now.getTime()).toBe(SESSION_POLICY.staff.idleMs)
    expect(row!.absoluteExpiresAt.getTime() - now.getTime()).toBe(SESSION_POLICY.staff.absoluteMs)
  })

  it('loads a live session with roles and permissions', async () => {
    const user = await createUser(['support_agent'])
    const s = await createSession(testDb, { userId: user.id, kind: 'staff' })
    const ctx = await loadSession(testDb, s.token)
    expect(ctx?.user.roles).toEqual(['support_agent'])
    expect(ctx?.user.permissions).toEqual(['view'])
    expect(ctx?.user.isStaff).toBe(true)
    expect(ctx?.mfaVerifiedAt).toBeNull()
  })

  it('expires on idle and on absolute timeout; touching slides idle but never past absolute', async () => {
    const user = await createUser()
    const t0 = new Date('2026-01-01T00:00:00Z')
    const s = await createSession(testDb, { userId: user.id, kind: 'staff' }, t0)
    const at = (ms: number) => new Date(t0.getTime() + ms)
    expect(await loadSession(testDb, s.token, at(29 * 60_000))).not.toBeNull() // touches → idle now t0+59m
    expect(await loadSession(testDb, s.token, at(58 * 60_000))).not.toBeNull()
    expect(await loadSession(testDb, s.token, at(58 * 60_000 + 31 * 60_000))).toBeNull() // idle gap > 30m
    // keep it alive every 20 min until the 12 h absolute limit
    const s2 = await createSession(testDb, { userId: user.id, kind: 'staff' }, t0)
    for (let m = 20; m < 12 * 60; m += 20) expect(await loadSession(testDb, s2.token, at(m * 60_000))).not.toBeNull()
    expect(await loadSession(testDb, s2.token, at(12 * 60 * 60_000))).toBeNull()
  })

  it('customer sessions last 7 days idle', async () => {
    const user = await createUser()
    const t0 = new Date('2026-01-01T00:00:00Z')
    const s = await createSession(testDb, { userId: user.id, kind: 'customer' }, t0)
    expect(await loadSession(testDb, s.token, new Date(t0.getTime() + 6 * 86_400_000))).not.toBeNull()
    expect(await loadSession(testDb, s.token, new Date(t0.getTime() + 14 * 86_400_000))).toBeNull()
  })

  it('revoke and rotate kill the old token', async () => {
    const user = await createUser()
    const a = await createSession(testDb, { userId: user.id, kind: 'customer' })
    const b = await rotateSession(testDb, a.id, { userId: user.id, kind: 'customer' })
    expect(b.token).not.toBe(a.token)
    expect(await loadSession(testDb, a.token)).toBeNull()
    expect(await loadSession(testDb, b.token)).not.toBeNull()
    await revokeSession(testDb, b.id)
    expect(await loadSession(testDb, b.token)).toBeNull()
  })

  it('blocked users and garbage tokens get no session', async () => {
    const user = await createUser(['customer'], { status: 'blocked' })
    const s = await createSession(testDb, { userId: user.id, kind: 'customer' })
    expect(await loadSession(testDb, s.token)).toBeNull()
    expect(await loadSession(testDb, 'nope')).toBeNull()
    expect(await loadSession(testDb, undefined)).toBeNull()
  })
})

describe('CSRF', () => {
  it('allows state change with the session-bound token and matching Origin', async () => {
    const { headers, user } = await loginAs()
    const res = await app.inject({ method: 'POST', url: '/t/echo', headers })
    expect(res.statusCode).toBe(200)
    expect(res.json().user).toBe(user.id)
  })

  it('rejects a missing or foreign token', async () => {
    const { headers } = await loginAs()
    const other = await loginAs()
    const missing = await app.inject({ method: 'POST', url: '/t/echo', headers: { cookie: headers.cookie } })
    expect(missing.statusCode).toBe(403)
    expect(missing.json().errorCode).toBe('CSRF_FAILED')
    const foreign = await app.inject({ method: 'POST', url: '/t/echo', headers: { ...headers, 'x-csrf-token': other.csrf } })
    expect(foreign.statusCode).toBe(403)
  })

  it('F-08: PUBLIC_ORIGIN is normalised (trailing slash) and may list several origins', async () => {
    expect(testConfig({ PUBLIC_ORIGIN: 'https://Bixyshop.ir/' }).PUBLIC_ORIGIN).toEqual(['https://bixyshop.ir'])
    expect(testConfig({ PUBLIC_ORIGIN: 'https://bixyshop.ir:443' }).PUBLIC_ORIGIN).toEqual(['https://bixyshop.ir'])
    expect(() => testConfig({ PUBLIC_ORIGIN: 'https://bixyshop.ir/shop' })).toThrow(/PUBLIC_ORIGIN/)
    expect(() => testConfig({ PUBLIC_ORIGIN: 'not a url' })).toThrow(/PUBLIC_ORIGIN/)
    const two = await makeApp({ PUBLIC_ORIGIN: 'http://localhost:5180/, https://staging.bixyshop.ir' })
    two.post('/t/echo2', async () => ({ ok: true }))
    try {
      for (const origin of ['http://localhost:5180', 'https://staging.bixyshop.ir']) {
        expect((await two.inject({ method: 'POST', url: '/t/echo2', headers: { origin }, payload: {} })).statusCode).toBe(200)
      }
      expect((await two.inject({ method: 'POST', url: '/t/echo2', headers: { origin: 'https://evil.example' }, payload: {} })).json().errorCode).toBe('CSRF_FAILED')
    } finally {
      await two.close()
    }
  })

  it('rejects a foreign Origin even without a session', async () => {
    const res = await app.inject({ method: 'POST', url: '/t/echo', headers: { origin: 'https://evil.example' } })
    expect(res.statusCode).toBe(403)
    expect(res.json().errorCode).toBe('CSRF_FAILED')
  })

  it('does not apply to GET', async () => {
    const { headers } = await loginAs()
    const res = await app.inject({ method: 'GET', url: '/t/auth', headers: { cookie: headers.cookie } })
    expect(res.statusCode).toBe(200)
  })

  it('token is bound to the session id', () => {
    expect(csrfTokenFor('k'.repeat(32), 'a')).not.toBe(csrfTokenFor('k'.repeat(32), 'b'))
  })
})

describe('auth hooks', () => {
  it('requireAuth: 401 without a session', async () => {
    const res = await app.inject({ method: 'GET', url: '/t/auth' })
    expect(res.statusCode).toBe(401)
    expect(res.json().errorCode).toBe('UNAUTHENTICATED')
  })

  it('requireStaff: customer 403, staff without MFA 403 MFA_REQUIRED, staff role on customer session 403, staff+MFA 200', async () => {
    const customer = await loginAs(['customer'])
    expect((await app.inject({ url: '/t/staff', headers: customer.headers })).json().errorCode).toBe('FORBIDDEN')
    const noMfa = await loginAs(['support_agent'], { mfa: false })
    const r = await app.inject({ url: '/t/staff', headers: noMfa.headers })
    expect(r.statusCode).toBe(403)
    expect(r.json().errorCode).toBe('MFA_REQUIRED')
    const wrongKind = await loginAs(['super_admin'], { kind: 'customer', mfa: true })
    expect((await app.inject({ url: '/t/staff', headers: wrongKind.headers })).statusCode).toBe(403)
    const ok = await loginAs(['support_agent'])
    expect((await app.inject({ url: '/t/staff', headers: ok.headers })).statusCode).toBe(200)
  })

  it('requirePermission: support agent lacks settings, super admin has it', async () => {
    const agent = await loginAs(['support_agent'])
    expect((await app.inject({ url: '/t/settings', headers: agent.headers })).statusCode).toBe(403)
    const admin = await loginAs(['super_admin'])
    expect((await app.inject({ url: '/t/settings', headers: admin.headers })).statusCode).toBe(200)
  })
})

describe('rate limiter', () => {
  it('counts within a fixed window and resets in the next', async () => {
    const opts = { limit: 3, windowSeconds: 60 }
    const t = new Date('2026-01-01T00:00:10Z')
    const results = []
    for (let i = 0; i < 4; i++) results.push(await hitRateLimit(testDb, 'k1', opts, t))
    expect(results.map((r) => r.allowed)).toEqual([true, true, true, false])
    expect(results[3]!.retryAfter).toBe(50)
    expect((await hitRateLimit(testDb, 'k1', opts, new Date('2026-01-01T00:01:00Z'))).allowed).toBe(true)
    expect((await hitRateLimit(testDb, 'k2', opts, t)).count).toBe(1)
  })

  it('is atomic under concurrency', async () => {
    const opts = { limit: 10, windowSeconds: 3600 }
    const rs = await Promise.all(Array.from({ length: 25 }, () => hitRateLimit(testDb, 'burst', opts)))
    expect(rs.filter((r) => r.allowed)).toHaveLength(10)
    expect(Math.max(...rs.map((r) => r.count))).toBe(25)
  })

  it('enforceRateLimit throws RATE_LIMITED with retryAfter', async () => {
    const opts = { limit: 1, windowSeconds: 60 }
    await enforceRateLimit(testDb, 'e', opts)
    await expect(enforceRateLimit(testDb, 'e', opts)).rejects.toMatchObject({ errorCode: 'RATE_LIMITED', statusCode: 429 })
  })
})

describe('audit', () => {
  it('redacts secrets and masks phones in metadata', async () => {
    await writeAudit(testDb, {
      action: 'auth.login.failure',
      metadata: { phone: '+989121236789', code: '12345', otp: '1', sessionToken: 'abc', nested: { totpSecret: 'x', who: '09121236789' }, reason: 'OTP_INVALID' },
    })
    const [row] = await testDb.select().from(auditEvents)
    expect(row!.metadata).toEqual({
      phone: '0912***6789',
      code: '[REDACTED]',
      otp: '[REDACTED]',
      sessionToken: '[REDACTED]',
      nested: { totpSecret: '[REDACTED]', who: '0912***6789' },
      reason: 'OTP_INVALID',
    })
  })

  it('audit_events is append-only', async () => {
    await writeAudit(testDb, { action: 'x' })
    await expect(testDb.execute(sql`update audit_events set action = 'y'`)).rejects.toThrow()
    await expect(testDb.execute(sql`delete from audit_events`)).rejects.toThrow()
    await expect(testDb.execute(sql`truncate audit_events`)).rejects.toMatchObject({ cause: { message: 'audit_events is append-only' } }) // F-07: even the owner
  })

  it('F-07: as bixy_app, audit_events allows only SELECT + INSERT, other tables full DML, and nothing is owned', async () => {
    const url = process.env.DATABASE_URL!
    await setAppRolePassword(url, 'bixy-app-test-only')
    const app = createDb(url.replace(/\/\/[^@]+@/, '//bixy_app:bixy-app-test-only@'))
    try {
      expect((await app.pool.query('select current_user as u')).rows[0].u).toBe('bixy_app')
      await writeAudit(app.db, { action: 'as.app' })
      expect(await app.db.select().from(auditEvents)).toHaveLength(1)
      for (const stmt of [`update audit_events set action = 'y'`, 'delete from audit_events', 'truncate audit_events']) {
        await expect(app.pool.query(stmt)).rejects.toThrow(/permission denied/)
      }
      await expect(app.pool.query('truncate users cascade')).rejects.toThrow(/permission denied/)
      const [u] = await app.db.insert(users).values({ phoneE164: '+989120000777' }).returning()
      await app.db.update(users).set({ displayName: 'x' }).where(eq(users.id, u!.id))
      await app.db.delete(users).where(eq(users.id, u!.id))
      const owned = await app.pool.query(`select count(*)::int as n from pg_tables where schemaname = 'public' and tableowner = 'bixy_app'`)
      expect(owned.rows[0].n).toBe(0)
    } finally {
      await app.pool.end()
    }
  })

  it('redact leaves ordinary data alone', () => {
    expect(redact({ a: 1, list: ['x'], errorCode: 'OTP_INVALID' })).toEqual({ a: 1, list: ['x'], errorCode: 'OTP_INVALID' })
  })
})

describe('mock SMS provider', () => {
  it('writes to sms_outbox and reports provider_health mock', async () => {
    await new MockSmsProvider(testDb).send({ phoneE164: '+989121236789', template: 'otp', body: 'کد ورود: 12345' })
    const [msg] = await testDb.select().from(smsOutbox)
    expect(msg).toMatchObject({ phoneE164: '+989121236789', provider: 'mock-sms', template: 'otp' })
    const [h] = await testDb.select().from(providerHealth)
    expect(h).toMatchObject({ provider: 'mock-sms', kind: 'sms', status: 'mock' })
  })
})

describe('health', () => {
  it('/api/health reports db ok and providers, no secrets', async () => {
    await app.sms.reportHealth()
    const res = await app.inject({ url: '/api/health' })
    expect(res.statusCode).toBe(200)
    const body = res.json()
    expect(body).toMatchObject({ status: 'ok', db: 'ok' })
    expect(body.providers).toEqual([expect.objectContaining({ provider: 'mock-sms', status: 'mock' })])
    expect(res.body).not.toContain(process.env.SESSION_SECRET!)
    expect(res.headers['x-request-id']).toBeTruthy()
  })

  it('/api/health/live', async () => {
    expect((await app.inject({ url: '/api/health/live' })).json()).toEqual({ status: 'ok' })
  })
})

describe('error format', () => {
  it('zod errors → 422 with details; phone errors → INVALID_PHONE', async () => {
    const bad = await app.inject({ method: 'POST', url: '/t/zod', payload: { phone: '09121236789', n: 'x' } })
    expect(bad.statusCode).toBe(422)
    expect(bad.json()).toMatchObject({ errorCode: 'VALIDATION_FAILED', requestId: expect.any(String), details: [expect.objectContaining({ path: 'n' })] })
    expect(bad.json().messageFa).toMatch(/[؀-ۿ]/)
    const phone = await app.inject({ method: 'POST', url: '/t/zod', payload: { phone: '123', n: 1 } })
    expect(phone.json().errorCode).toBe('INVALID_PHONE')
  })

  it('unknown errors → 500 INTERNAL_ERROR without internals', async () => {
    const res = await app.inject({ url: '/t/boom' })
    expect(res.statusCode).toBe(500)
    expect(res.json().errorCode).toBe('INTERNAL_ERROR')
    expect(res.body).not.toContain('secret internals')
  })

  it('a failed query is logged without its bound values (params, pg detail)', async () => {
    const u = await createUser(['customer'])
    const err = await testDb.insert(users).values({ phoneE164: u.phoneE164 }).then(() => null, (e: unknown) => e)
    expect(String((err as Error).message)).toContain(u.phoneE164) // drizzle embeds params in message and stack
    const lines: string[] = []
    const log = pino({ redact: { paths: LOG_REDACT_PATHS, censor: logCensor } }, { write: (s: string) => void lines.push(s) })
    log.error({ err: loggableError(err) }, 'unhandled error')
    log.error({ err: Object.assign(new Error('dup'), { detail: `Key (phone_e164)=(${u.phoneE164}) already exists.`, params: [u.phoneE164] }) }, 'raw pg')
    const out = lines.join('\n')
    expect(out).not.toContain('insert into') // U-01: no query text either
    expect(out).toContain('23505')
    expect(out).not.toContain(u.phoneE164.slice(3))
  })

  it('404, malformed JSON and Retry-After', async () => {
    const nf = await app.inject({ url: '/api/nope' })
    expect(nf.statusCode).toBe(404)
    expect(nf.json().errorCode).toBe('NOT_FOUND')
    const mal = await app.inject({ method: 'POST', url: '/t/zod', headers: { 'content-type': 'application/json' }, payload: '{bad' })
    expect(mal.statusCode).toBe(400)
    expect(mal.json().errorCode).toBe('VALIDATION_FAILED')
    const lim = await app.inject({ url: '/t/limited' })
    expect(lim.statusCode).toBe(429)
    expect(lim.headers['retry-after']).toBe('42')
    expect(lim.json().retryAfter).toBe(42)
  })
})

describe('F-06 IP keys', () => {
  it('keys IPv6 by its /64 prefix and IPv4 (also IPv4-mapped) by the address', () => {
    expect(ipKey('2001:db8:abcd:12:1::5')).toBe('2001:db8:abcd:12::/64')
    expect(ipKey('2001:0db8:abcd:0012:ffff:1:2:3')).toBe('2001:db8:abcd:12::/64')
    expect(ipKey('2001:db8::1')).toBe('2001:db8:0:0::/64')
    expect(ipKey('fe80::1%eth0')).toBe('fe80:0:0:0::/64')
    expect(ipKey('::ffff:10.1.2.3')).toBe('10.1.2.3')
    expect(ipKey('10.1.2.3')).toBe('10.1.2.3')
    const s = 'k'.repeat(32)
    expect(hashIp(s, '2001:db8:abcd:12::1')).toBe(hashIp(s, '2001:db8:abcd:12:ffff::9'))
    expect(hashIp(s, '2001:db8:abcd:12::1')).not.toBe(hashIp(s, '2001:db8:abcd:13::1'))
    expect(hashIp(s, '10.0.0.1')).not.toBe(hashIp(s, '10.0.0.2'))
  })

  it('per-IP limits treat a whole IPv6 /64 as one client', async () => {
    const app = await makeApp()
    try {
      for (let i = 0; i < 20; i++) {
        const r = await app.inject({ method: 'POST', url: '/api/auth/otp/request', payload: { phone: `0912000${String(i).padStart(4, '0')}` }, remoteAddress: `2001:db8:1:2::${(i + 1).toString(16)}` })
        expect(r.statusCode).toBe(202)
      }
      const over = await app.inject({ method: 'POST', url: '/api/auth/otp/request', payload: { phone: '09129999999' }, remoteAddress: '2001:db8:1:2:aaaa::1' })
      expect(over.statusCode).toBe(429)
      const other = await app.inject({ method: 'POST', url: '/api/auth/otp/request', payload: { phone: '09129999999' }, remoteAddress: '2001:db8:1:3::1' })
      expect(other.statusCode).toBe(202)
    } finally {
      await app.close()
    }
  })
})

describe('config', () => {
  const prod = {
    ...process.env,
    NODE_ENV: 'production',
    COOKIE_SECURE: 'true',
    PUBLIC_ORIGIN: 'https://bixyshop.ir',
    DEV_INBOX_ENABLED: 'false',
  }
  it('refuses production with mock SMS and names the problem without values', () => {
    expect(() => loadConfig(prod)).toThrow(/SMS_PROVIDER=mock/)
    try {
      loadConfig(prod)
    } catch (e) {
      expect(String(e)).not.toContain(process.env.SESSION_SECRET!)
    }
  })
  it('refuses production with dev inbox on, insecure cookies or placeholder secrets', () => {
    expect(() => loadConfig({ ...prod, DEV_INBOX_ENABLED: 'true' })).toThrow(/DEV_INBOX_ENABLED/)
    expect(() => loadConfig({ ...prod, COOKIE_SECURE: 'false' })).toThrow(/COOKIE_SECURE/)
    expect(() => loadConfig({ ...prod, SESSION_SECRET: 'insecure-dev-only-session-secret-0000000' })).toThrow(/SESSION_SECRET/)
  })
  it('F-06: OTP_LENGTH defaults to 6 and must be at least 6 outside tests', () => {
    expect(loadConfig({ ...process.env, OTP_LENGTH: undefined }).OTP_LENGTH).toBe(6)
    expect(() => loadConfig({ ...process.env, NODE_ENV: 'development', OTP_LENGTH: '5' })).toThrow(/OTP_LENGTH/)
    expect(loadConfig({ ...process.env, NODE_ENV: 'development', OTP_LENGTH: '6' }).OTP_LENGTH).toBe(6)
    expect(testConfig({ OTP_LENGTH: '5' }).OTP_LENGTH).toBe(5) // NODE_ENV=test may use shorter codes
  })
  it('rejects short secrets and a bad MFA key', () => {
    expect(() => testConfig({ SESSION_SECRET: 'short' })).toThrow(/SESSION_SECRET/)
    expect(() => testConfig({ MFA_ENCRYPTION_KEY: 'abc' })).toThrow(/MFA_ENCRYPTION_KEY/)
  })
  it('.env.example works for development and every placeholder is refused in production', () => {
    const text = readFileSync(new URL('../../../.env.example', import.meta.url), 'utf8')
    const example = Object.fromEntries(
      text.split(/\r?\n/).filter((l) => /^[A-Z_]+=/.test(l)).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)]),
    )
    expect(loadConfig(example).PORT).toBe(4100)
    const msg = (() => {
      try {
        loadConfig({ ...example, NODE_ENV: 'production' })
      } catch (e) {
        return String(e)
      }
      return ''
    })()
    for (const k of ['SMS_PROVIDER', 'COOKIE_SECURE', 'PUBLIC_ORIGIN', 'SESSION_SECRET', 'OTP_PEPPER', 'MFA_ENCRYPTION_KEY', 'MOCK_INBOX_PIN']) {
      expect(msg).toContain(k)
    }
  })
  it('staging allows mock SMS and the dev inbox but keeps the hardening and closed live gates', () => {
    const strong = {
      SESSION_SECRET: 'Zq7vR2mK9xW4pL8tN3bY6cH1jF5dS0gA',
      OTP_PEPPER: 'pE4rT8yU2iO6aS0dF3gH7jK1lZ5xC9vB',
      MFA_ENCRYPTION_KEY: Buffer.from(Array.from({ length: 32 }, (_, i) => (i * 37 + 11) % 256)).toString('base64'),
      MOCK_INBOX_PIN: 'k3J8pQ2wZ7',
    }
    const staging = { ...prod, ...strong, NODE_ENV: 'staging', DEV_INBOX_ENABLED: 'true' }
    expect(loadConfig(staging).NODE_ENV).toBe('staging')
    expect(() => loadConfig({ ...staging, COOKIE_SECURE: 'false' })).toThrow(/COOKIE_SECURE/)
    expect(() => loadConfig({ ...staging, PUBLIC_ORIGIN: 'http://bixyshop.ir' })).toThrow(/PUBLIC_ORIGIN/)
    expect(() => loadConfig({ ...staging, SESSION_SECRET: 'insecure-dev-only-session-secret-0000000' })).toThrow(/SESSION_SECRET/)
    expect(() => loadConfig({ ...staging, LIVE_PAYMENT_ENABLED: 'true' })).toThrow(/LIVE_/)
    expect(() => loadConfig({ ...staging, PRODUCTION_CHECKOUT_ENABLED: 'true' })).toThrow(/PRODUCTION_CHECKOUT_ENABLED/)
  })
  it('requires an inbox PIN when the dev inbox is on', () => {
    const env: Record<string, string | undefined> = { ...process.env, DEV_INBOX_ENABLED: 'true' }
    delete env.MOCK_INBOX_PIN
    expect(() => loadConfig(env)).toThrow(/MOCK_INBOX_PIN/)
  })
})
