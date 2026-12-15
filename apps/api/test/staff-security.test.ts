import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { eq } from 'drizzle-orm'
import { generate } from 'otplib'
import type { FastifyInstance } from 'fastify'
import { ROLE_PERMISSIONS } from '@bixyshop/shared'
import { createSession, loadSession } from '../src/core/sessions'
import { csrfTokenFor } from '../src/core/csrf'
import { SESSION_COOKIE } from '../src/core/cookies'
import { auditEvents, mfaEnrollmentCodes, sessions, staffMfa, userRoles, users } from '../src/db/schema'
import { adminPhone } from '../src/modules/admin'
import { MFA_PENDING_MS, checkCode, decryptSecret, encryptSecret, issueEnrollmentCode, matchTotp } from '../src/modules/staff/mfa'
import { main } from '../src/cli/provision-admin'
import { main as staffAdmin } from '../src/cli/staff-admin'
import { createUser, loginAs, makeApp, testDb } from './helpers'

const KEY = process.env.MFA_ENCRYPTION_KEY!
let app: FastifyInstance
beforeAll(async () => {
  app = await makeApp()
  await app.ready()
})
afterAll(async () => app.close())

const post = (url: string, headers: Record<string, string>, payload?: unknown) => app.inject({ method: 'POST', url, headers, payload: payload ?? {} })
const totp = (secret: string, offsetSeconds = 0) => generate({ secret, epoch: Math.floor(Date.now() / 1000) + offsetSeconds })
const wrong = (code: string) => String((Number(code) + 500_000) % 1_000_000).padStart(6, '0')
/** Headers for the session a successful MFA response rotated to. */
const rotated = (res: Awaited<ReturnType<typeof post>>) => {
  const token = res.cookies.find((c) => c.name === SESSION_COOKIE)!.value
  const csrf: string = res.json().csrfToken
  return { token, headers: { cookie: `${SESSION_COOKIE}=${token}; bx_csrf=${csrf}`, 'x-csrf-token': csrf, origin: process.env.PUBLIC_ORIGIN! } }
}
const auditActions = async () => (await testDb.select({ a: auditEvents.action }).from(auditEvents)).map((r) => r.a)

/** Staff user with a confirmed TOTP enrollment (secret known to the test) on a session without MFA yet. */
async function enrolledStaff(roles: Parameters<typeof loginAs>[0] = ['super_admin']) {
  const login = await loginAs(roles, { mfa: false })
  const secret = 'JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP'
  await testDb.insert(staffMfa).values({ userId: login.user.id, totpSecretEnc: encryptSecret(KEY, login.user.id, secret), enrolledAt: new Date() })
  return { ...login, secret }
}

describe('TOTP primitives', () => {
  const secret = 'JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP'
  const t = Date.UTC(2026, 0, 1, 0, 0, 15) // middle of a step
  const at = (s: number) => generate({ secret, epoch: t / 1000 + s })

  it('accepts ±1 step, rejects ±2 steps and reused/older steps', async () => {
    const step = Math.floor(t / 30_000)
    expect(await matchTotp(secret, await at(0), null, t)).toBe(step)
    expect(await matchTotp(secret, await at(-30), null, t)).toBe(step - 1)
    expect(await matchTotp(secret, await at(30), null, t)).toBe(step + 1)
    expect(await matchTotp(secret, await at(-60), null, t)).toBeNull()
    expect(await matchTotp(secret, await at(60), null, t)).toBeNull()
    expect(await matchTotp(secret, await at(0), step, t)).toBeNull() // replay of the same step
    expect(await matchTotp(secret, await at(-30), step, t)).toBeNull() // older step after a newer one was used
    expect(await matchTotp(secret, await at(30), step, t)).toBe(step + 1)
  })

  it('AES-256-GCM secret round-trips, is not plaintext and is bound to the user', () => {
    const enc = encryptSecret(KEY, 'user-a', secret)
    expect(enc).not.toContain(secret)
    expect(encryptSecret(KEY, 'user-a', secret)).not.toBe(enc) // random IV
    expect(decryptSecret(KEY, 'user-a', enc)).toBe(secret)
    expect(() => decryptSecret(KEY, 'user-b', enc)).toThrow()
    expect(() => decryptSecret(Buffer.alloc(32, 9).toString('base64'), 'user-a', enc)).toThrow()
  })
})

describe('MFA enrollment and verification', () => {
  it('enroll start → secret shown once, stored encrypted; confirm marks the session verified; the code cannot be replayed', async () => {
    const { headers, user, session } = await loginAs(['support_agent'], { mfa: false })
    expect((await app.inject({ url: '/api/admin/me', headers })).json().errorCode).toBe('MFA_REQUIRED')

    const enrollmentCode = await issueEnrollmentCode(testDb, user.id)
    const start = await post('/api/auth/mfa/enroll/start', headers, { enrollmentCode })
    expect(start.statusCode).toBe(200)
    const { secretBase32, otpauthUrl } = start.json()
    expect(otpauthUrl).toMatch(/^otpauth:\/\/totp\/.*secret=/)
    expect(otpauthUrl).not.toContain(user.phoneE164.slice(-7)) // label uses the masked phone

    const [row] = await testDb.select().from(staffMfa).where(eq(staffMfa.userId, user.id))
    expect(row!.enrolledAt).toBeNull()
    expect(row!.totpSecretEnc).not.toContain(secretBase32)
    expect(JSON.stringify(await testDb.select().from(auditEvents))).not.toContain(secretBase32)

    // verify before confirming → not enrolled
    expect((await post('/api/auth/mfa/verify', headers, { code: await totp(secretBase32) })).json().errorCode).toBe('MFA_NOT_ENROLLED')

    const code = await totp(secretBase32)
    const confirm = await post('/api/auth/mfa/enroll/confirm', headers, { code })
    expect(confirm.statusCode).toBe(200)
    // session rotated: the pre-MFA id is dead, the new one is MFA-verified
    expect(await loadSession(testDb, session.token)).toBeNull()
    expect((await app.inject({ url: '/api/admin/me', headers })).statusCode).toBe(401)
    const next = rotated(confirm)
    expect((await loadSession(testDb, next.token))!.mfaVerifiedAt).not.toBeNull()
    expect((await app.inject({ url: '/api/admin/me', headers: next.headers })).statusCode).toBe(200)

    const replay = await post('/api/auth/mfa/verify', next.headers, { code })
    expect(replay.statusCode).toBe(401)
    expect(replay.json().errorCode).toBe('MFA_INVALID')
    expect((await post('/api/auth/mfa/enroll/start', next.headers)).json().errorCode).toBe('MFA_ALREADY_ENROLLED')
    expect((await post('/api/auth/mfa/enroll/confirm', next.headers, { code })).json().errorCode).toBe('MFA_ALREADY_ENROLLED')
    expect(await auditActions()).toEqual(expect.arrayContaining(['auth.mfa.enroll.start', 'auth.mfa.enroll.confirm', 'auth.mfa.verify.failure']))
  })

  it('F-02: first enrollment needs the one-time code from provisioning; it is single use and expires', async () => {
    const { headers, user } = await loginAs(['super_admin'], { mfa: false })
    // no code issued, missing code, wrong code → refused, nothing stored
    for (const body of [{}, { enrollmentCode: 'WRONGWRONG12' }]) {
      const r = await post('/api/auth/mfa/enroll/start', headers, body)
      expect(r.statusCode).toBe(403)
      expect(r.json().errorCode).toBe('MFA_ENROLL_CODE_INVALID')
    }
    const code = await issueEnrollmentCode(testDb, user.id)
    expect(code).toMatch(/^[A-Z2-9]{12}$/)
    expect((await post('/api/auth/mfa/enroll/start', headers, { enrollmentCode: (code[0] === 'X' ? 'Y' : 'X') + code.slice(1) })).statusCode).toBe(403)
    expect(await testDb.select().from(staffMfa)).toHaveLength(0)
    expect(JSON.stringify(await testDb.select().from(mfaEnrollmentCodes))).not.toContain(code) // stored hashed

    const start = await post('/api/auth/mfa/enroll/start', headers, { enrollmentCode: code.toLowerCase() })
    expect(start.statusCode).toBe(200)
    const confirm = await post('/api/auth/mfa/enroll/confirm', headers, { code: await totp(start.json().secretBase32) })
    expect(confirm.statusCode).toBe(200)
    const [used] = await testDb.select().from(mfaEnrollmentCodes)
    expect(used!.usedAt).not.toBeNull()
    expect((await auditActions()).filter((a) => a === 'auth.mfa.enroll.refused')).toHaveLength(3)

    // expired code
    const late = await loginAs(['super_admin'], { mfa: false })
    const lateCode = await issueEnrollmentCode(testDb, late.user.id, new Date(Date.now() - 25 * 3600_000))
    expect((await post('/api/auth/mfa/enroll/start', late.headers, { enrollmentCode: lateCode })).json().errorCode).toBe('MFA_ENROLL_CODE_INVALID')
  })

  it('F-02: a pending secret under 10 minutes old cannot be replaced (MFA_ENROLL_PENDING, audited)', async () => {
    const { headers, user } = await loginAs(['super_admin'], { mfa: false })
    const enrollmentCode = await issueEnrollmentCode(testDb, user.id)
    const first = await post('/api/auth/mfa/enroll/start', headers, { enrollmentCode })
    expect(first.statusCode).toBe(200)
    const [before] = await testDb.select().from(staffMfa)
    const again = await post('/api/auth/mfa/enroll/start', headers, { enrollmentCode })
    expect(again.statusCode).toBe(409)
    expect(again.json().errorCode).toBe('MFA_ENROLL_PENDING')
    const [after] = await testDb.select().from(staffMfa)
    expect(after!.totpSecretEnc).toBe(before!.totpSecretEnc)
    // concurrent starts: exactly one wins
    await testDb.update(staffMfa).set({ startedAt: new Date(Date.now() - MFA_PENDING_MS - 1000) })
    const both = await Promise.all([1, 2, 3].map(() => post('/api/auth/mfa/enroll/start', headers, { enrollmentCode })))
    expect(both.map((r) => r.statusCode).sort()).toEqual([200, 409, 409])
    expect(await auditActions()).toContain('auth.mfa.enroll.refused')
  })

  it('F-02: already-enrolled staff are unaffected (verify needs no enrollment code)', async () => {
    const a = await enrolledStaff()
    expect((await post('/api/auth/mfa/verify', a.headers, { code: await totp(a.secret) })).statusCode).toBe(200)
  })

  it('verify on a new login marks only that session; a replayed code on another session is rejected', async () => {
    const a = await enrolledStaff()
    const code = await totp(a.secret)
    const ok = await post('/api/auth/mfa/verify', a.headers, { code: code.split('').map((d) => '۰۱۲۳۴۵۶۷۸۹'[Number(d)]).join('') }) // Persian digits accepted
    expect(ok.statusCode).toBe(200)
    expect(ok.json().csrfToken).toEqual(expect.any(String))
    expect((await app.inject({ url: '/api/admin/users', headers: a.headers })).statusCode).toBe(401) // old id revoked
    expect((await app.inject({ url: '/api/admin/users', headers: rotated(ok).headers })).statusCode).toBe(200)

    const s2 = await createSession(testDb, { userId: a.user.id, kind: 'staff' })
    const csrf = csrfTokenFor(process.env.SESSION_SECRET!, s2.id)
    const h2 = { cookie: `${SESSION_COOKIE}=${s2.token}`, 'x-csrf-token': csrf, origin: process.env.PUBLIC_ORIGIN! }
    expect((await post('/api/auth/mfa/verify', h2, { code })).json().errorCode).toBe('MFA_INVALID')
    expect((await loadSession(testDb, s2.token))!.mfaVerifiedAt).toBeNull()
    expect(await auditActions()).toContain('auth.mfa.verify.success')
  })

  it('throttles: 5 wrong codes → 401, then 429 even for a correct code', async () => {
    const a = await enrolledStaff()
    for (let i = 0; i < 5; i++) {
      const r = await post('/api/auth/mfa/verify', a.headers, { code: wrong(await totp(a.secret)) })
      expect(r.statusCode).toBe(401)
    }
    const blocked = await post('/api/auth/mfa/verify', a.headers, { code: await totp(a.secret) })
    expect(blocked.statusCode).toBe(429)
    expect(blocked.json().errorCode).toBe('RATE_LIMITED')
    expect(blocked.json().retryAfter).toBeGreaterThan(0)
    expect(await auditActions()).toContain('auth.rate_limited')
  })

  it('throttle holds under concurrency: 20 parallel wrong codes → at most 5 × 401, rest 429, one lockout audit', async () => {
    const a = await enrolledStaff()
    const bad = wrong(await totp(a.secret))
    const codes = (await Promise.all(Array.from({ length: 20 }, () => post('/api/auth/mfa/verify', a.headers, { code: bad })))).map((r) => r.statusCode)
    expect(codes.filter((c) => c === 401)).toHaveLength(5)
    expect(codes.filter((c) => c === 429)).toHaveLength(15)
    expect((await auditActions()).filter((x) => x === 'auth.rate_limited')).toHaveLength(1)
  })

  it('successful codes do not spend the failure budget', async () => {
    const a = await enrolledStaff()
    const t0 = Math.floor(Date.now() / 900_000) * 900_000 + 15_000 // start of a 15-min window, mid-step
    for (let i = 0; i < 7; i++) {
      const t = t0 + i * 30_000
      await checkCode(testDb, KEY, { userId: a.user.id, ipHash: null }, await generate({ secret: a.secret, epoch: t / 1000 }), 'verify', t)
    }
    for (let i = 0; i < 5; i++) {
      await expect(checkCode(testDb, KEY, { userId: a.user.id, ipHash: null }, '000000', 'verify', t0 + 300_000)).rejects.toMatchObject({ errorCode: 'MFA_INVALID' })
    }
    await expect(checkCode(testDb, KEY, { userId: a.user.id, ipHash: null }, '000000', 'verify', t0 + 300_000)).rejects.toMatchObject({ errorCode: 'RATE_LIMITED' })
  })

  it('rejects malformed codes, anonymous callers, customers and staff roles on customer sessions', async () => {
    const a = await enrolledStaff()
    expect((await post('/api/auth/mfa/verify', a.headers, { code: '12ab56' })).statusCode).toBe(422)
    expect((await app.inject({ method: 'POST', url: '/api/auth/mfa/enroll/start', payload: {} })).statusCode).toBe(401)
    const customer = await loginAs(['customer'])
    expect((await post('/api/auth/mfa/enroll/start', customer.headers)).statusCode).toBe(403)
    const wrongKind = await loginAs(['super_admin'], { kind: 'customer', mfa: false })
    expect((await post('/api/auth/mfa/enroll/start', wrongKind.headers)).statusCode).toBe(403)
  })
})

describe('admin RBAC', () => {
  const adminRoutes = () =>
    [...app.printRoutes({ commonPrefix: false }).matchAll(/(\/api\/admin\S*) \(([^)]+)\)/g)].flatMap(([, url, methods]) =>
      methods!.split(', ').filter((m) => m !== 'HEAD').map((method) => ({ method, url: url! })),
    )

  it('a customer session gets 403 on every /api/admin route; anonymous gets 401', async () => {
    const routes = adminRoutes()
    expect(routes.map((r) => r.url)).toEqual(expect.arrayContaining(['/api/admin/me', '/api/admin/users']))
    const { headers } = await loginAs(['customer'])
    for (const r of routes) {
      const res = await app.inject({ method: r.method as 'GET', url: r.url, headers })
      expect(res.statusCode, `${r.method} ${r.url}`).toBe(403)
      expect((await app.inject({ method: r.method as 'GET', url: r.url })).statusCode).toBe(401)
    }
  })

  it('staff without MFA → 403 MFA_REQUIRED on every admin route', async () => {
    const { headers } = await loginAs(['super_admin'], { mfa: false })
    for (const r of adminRoutes()) {
      const res = await app.inject({ method: r.method as 'GET', url: r.url, headers })
      expect(res.statusCode).toBe(403)
      expect(res.json().errorCode).toBe('MFA_REQUIRED')
    }
  })

  it('staff with MFA but without settings → 403 on /api/admin/users; /api/admin/me works', async () => {
    for (const role of ['support_agent', 'fulfillment_operator', 'catalog_manager', 'pricing_manager', 'risk_reviewer', 'finance_admin'] as const) {
      const { headers } = await loginAs([role])
      const me = await app.inject({ url: '/api/admin/me', headers })
      expect(me.statusCode).toBe(200)
      expect(me.json().user).toMatchObject({ roles: [role], isStaff: true, mfaVerified: true })
      expect((await app.inject({ url: '/api/admin/users', headers })).json().errorCode).toBe('FORBIDDEN')
    }
  })

  it('support_agent never has verification, rates or finance (server-side permissions)', async () => {
    const { headers } = await loginAs(['support_agent'])
    const perms: string[] = (await app.inject({ url: '/api/admin/me', headers })).json().user.permissions
    for (const p of ['verification', 'rates', 'finance', 'settings']) expect(perms).not.toContain(p)
    expect(ROLE_PERMISSIONS.support_agent).toEqual(['view'])
  })

  it('super_admin lists users with roles; phones are masked unless canOnCustomer fullPhone (finance or verification)', async () => {
    const { headers } = await loginAs(['super_admin'])
    const c = await createUser(['customer'], { displayName: 'مشتری' })
    const res = await app.inject({ url: '/api/admin/users', headers })
    expect(res.statusCode).toBe(200)
    const row = res.json().users.find((u: { id: string }) => u.id === c.id)
    expect(row).toMatchObject({ displayName: 'مشتری', roles: ['customer'], status: 'active', phone: `0${c.phoneE164.slice(3)}` })
    expect(adminPhone('+989121236789', ['view', 'settings'])).toBe('0912***6789')
    expect(adminPhone('+989121236789', ['view', 'finance'])).toBe('09121236789')
    expect(adminPhone('+989121236789', ['view', 'verification'])).toBe('09121236789')
  })
})

describe('staff session policy', () => {
  const staffHeaders = (s: { id: string; token: string }) => ({ cookie: `${SESSION_COOKIE}=${s.token}` })

  it('idle 30 min: a staff session unseen for 31 min is dead (new login + MFA needed)', async () => {
    const user = await createUser(['super_admin'])
    const t0 = new Date(Date.now() - 31 * 60_000)
    const s = await createSession(testDb, { userId: user.id, kind: 'staff', mfaVerifiedAt: t0 }, t0)
    const res = await app.inject({ url: '/api/admin/me', headers: staffHeaders(s) })
    expect(res.statusCode).toBe(401)
    expect(res.json().errorCode).toBe('UNAUTHENTICATED')
  })

  it('absolute 12 h: an active staff session dies at 12 h even if recently seen', async () => {
    const user = await createUser(['super_admin'])
    const t0 = new Date(Date.now() - 12 * 3_600_000 - 1000)
    const s = await createSession(testDb, { userId: user.id, kind: 'staff', mfaVerifiedAt: t0 }, t0)
    await testDb.update(sessions).set({ lastSeenAt: new Date(), idleExpiresAt: new Date(Date.now() + 20 * 60_000) }).where(eq(sessions.id, s.id))
    expect((await app.inject({ url: '/api/admin/me', headers: staffHeaders(s) })).statusCode).toBe(401)
    // a fresh staff session lasts at most 12 h absolute and 30 min idle
    const fresh = await createSession(testDb, { userId: user.id, kind: 'staff', mfaVerifiedAt: new Date() })
    expect(fresh.absoluteExpiresAt.getTime() - Date.now()).toBeLessThanOrEqual(12 * 3_600_000)
    expect(fresh.idleExpiresAt.getTime() - Date.now()).toBeLessThanOrEqual(30 * 60_000)
    expect((await app.inject({ url: '/api/admin/me', headers: staffHeaders(fresh) })).statusCode).toBe(200)
  })
})

describe('admin provisioning CLI', () => {
  const run = async (...argv: string[]) => {
    const out: string[] = []
    const code = await main(argv, { db: testDb, log: (s) => out.push(s), error: (s) => out.push(s) })
    return { code, out: out.join('\n') }
  }
  const superAdmins = async () => testDb.select().from(userRoles).where(eq(userRoles.role, 'super_admin'))

  it('creates the first super_admin with an audit event and prints only the masked phone', async () => {
    const r = await run('--phone', '۰۹۱۲۱۲۳۶۷۸۹', '--name', 'مدیر')
    expect(r.code).toBe(0)
    expect(r.out).toContain('0912***6789')
    const printed = r.out.match(/enrollment code \(valid 24 h, single use\): ([A-Z2-9]{12})/)![1]!
    expect(await auditActions()).toContain('auth.mfa.enroll.code_issued')
    expect(JSON.stringify(await testDb.select().from(auditEvents))).not.toContain(printed)
    expect(r.out).not.toContain('09121236789')
    expect(r.out).not.toMatch(/password/i)
    const [u] = await testDb.select().from(users).where(eq(users.phoneE164, '+989121236789'))
    expect(u!.displayName).toBe('مدیر')
    expect((await superAdmins()).map((x) => x.userId)).toEqual([u!.id])
    expect(await auditActions()).toEqual(expect.arrayContaining(['admin.provision', 'admin.role.change']))
    const audits = await testDb.select().from(auditEvents)
    expect(JSON.stringify(audits)).not.toContain('09121236789')
  })

  it('refuses a second super_admin without --additional; allows it with the flag; re-running is a no-op', async () => {
    expect((await run('--phone', '09121236789', '--name', 'A')).code).toBe(0)
    const refused = await run('--phone', '09351112222', '--name', 'B')
    expect(refused.code).toBe(1)
    expect(refused.out).toMatch(/--additional/)
    expect(await superAdmins()).toHaveLength(1)
    expect((await run('--phone', '09351112222', '--name', 'B', '--additional')).code).toBe(0)
    expect(await superAdmins()).toHaveLength(2)
    const again = await run('--phone', '09121236789', '--name', 'A')
    expect(again.code).toBe(0)
    expect(again.out).toMatch(/already/)
  })

  it('promotes an existing customer and revokes their sessions (fresh staff login + TOTP required)', async () => {
    const { user, session } = await loginAs(['customer'])
    expect((await run('--phone', user.phoneE164, '--name', 'Promoted')).code).toBe(0)
    expect(await loadSession(testDb, session.token)).toBeNull()
    const roles = (await testDb.select().from(userRoles).where(eq(userRoles.userId, user.id))).map((r) => r.role).sort()
    expect(roles).toEqual(['customer', 'super_admin'])
  })

  it('rejects bad input', async () => {
    expect((await run('--phone', '09121236789')).code).toBe(2)
    expect((await run('--bogus')).code).toBe(2)
    expect((await run('--phone', '12345', '--name', 'X')).code).toBe(1)
    const blocked = await createUser(['customer'], { status: 'blocked' })
    expect((await run('--phone', blocked.phoneE164, '--name', 'X')).code).toBe(1)
    expect(await superAdmins()).toHaveLength(0)
  })
})

describe('F-17 staff admin CLI', () => {
  const run = async (...argv: string[]) => {
    const out: string[] = []
    const code = await staffAdmin(argv, { db: testDb, log: (s) => out.push(s), error: (s) => out.push(s) })
    return { code, out: out.join('\n') }
  }
  const auditFor = async (action: string, userId: string) =>
    testDb.select().from(auditEvents).where(eq(auditEvents.action, action)).then((rows) => rows.filter((r) => r.targetId === userId))

  it('revoke-role removes one role, audits it and ends every session', async () => {
    const { user, session } = await loginAs(['customer', 'support_agent', 'fulfillment_operator'])
    const r = await run('revoke-role', '--phone', user.phoneE164, '--role', 'support_agent')
    expect(r.code).toBe(0)
    expect(r.out).not.toContain(user.phoneE164.slice(3))
    const roles = (await testDb.select().from(userRoles).where(eq(userRoles.userId, user.id))).map((x) => x.role).sort()
    expect(roles).toEqual(['customer', 'fulfillment_operator'])
    expect(await loadSession(testDb, session.token)).toBeNull()
    const [a] = await auditFor('admin.role.change', user.id)
    expect(a!.metadata).toMatchObject({ change: 'revoke', role: 'support_agent', source: 'cli' })
    expect((await run('revoke-role', '--phone', user.phoneE164, '--role', 'support_agent')).code).toBe(1) // not held
    expect((await run('revoke-role', '--phone', user.phoneE164, '--role', 'customer')).code).toBe(1)
    expect((await run('revoke-role', '--phone', user.phoneE164)).code).toBe(2)
  })

  it('block sets the user blocked, audits it and ends every session', async () => {
    const { user, session } = await loginAs(['super_admin'])
    expect((await run('block', '--phone', user.phoneE164)).code).toBe(0)
    const [u] = await testDb.select().from(users).where(eq(users.id, user.id))
    expect(u!.status).toBe('blocked')
    expect(await loadSession(testDb, session.token)).toBeNull()
    expect(await auditFor('admin.user.block', user.id)).toHaveLength(1)
    expect((await run('block', '--phone', user.phoneE164)).code).toBe(1) // already blocked
    expect((await run('block', '--phone', '09359999999')).code).toBe(1) // unknown phone
  })

  it('reset-mfa clears the authenticator, issues a new enrollment code that works, audits and ends sessions', async () => {
    const a = await enrolledStaff()
    const r = await run('reset-mfa', '--phone', a.user.phoneE164)
    expect(r.code).toBe(0)
    const code = r.out.match(/enrollment code \(valid 24 h, single use\): ([A-Z2-9]{12})/)![1]!
    expect(await testDb.select().from(staffMfa).where(eq(staffMfa.userId, a.user.id))).toHaveLength(0)
    expect(await loadSession(testDb, a.session.token)).toBeNull()
    expect(await auditFor('auth.mfa.reset', a.user.id)).toHaveLength(1)
    expect(await auditFor('auth.mfa.enroll.code_issued', a.user.id)).toHaveLength(1)
    const fresh = await createSession(testDb, { userId: a.user.id, kind: 'staff' })
    const csrf = csrfTokenFor(process.env.SESSION_SECRET!, fresh.id)
    const h = { cookie: `${SESSION_COOKIE}=${fresh.token}; bx_csrf=${csrf}`, 'x-csrf-token': csrf, origin: process.env.PUBLIC_ORIGIN! }
    expect((await post('/api/auth/mfa/enroll/start', h, { enrollmentCode: code })).statusCode).toBe(200)
    const customer = await createUser(['customer'])
    expect((await run('reset-mfa', '--phone', customer.phoneE164)).code).toBe(1) // not staff
  })
})
