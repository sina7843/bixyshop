import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { eq } from 'drizzle-orm'
import type { FastifyInstance } from 'fastify'
import { randomUUID } from 'node:crypto'
import { auditEvents, otpChallenges, rateLimitCounters, sessions, smsOutbox, userRoles, users } from '../../db/schema'
import { pruneHousekeeping } from '../../core/prune'
import { sha256Hex } from '../../core/crypto'
import { logReq } from '../../core/redact'
import { MockSmsProvider } from '../../core/sms'
import { buildApp } from '../../app'
import { drizzle } from 'drizzle-orm/node-postgres'
import { createUser, loginAs, makeApp, testConfig, testDb } from '../../../test/helpers'

const PIN = process.env.MOCK_INBOX_PIN!
const ORIGIN = process.env.PUBLIC_ORIGIN!
const PHONE = '+989121234567'

let app: FastifyInstance
beforeAll(async () => {
  // Staff logins below read their code from the inbox; the F-09 test checks the default (false) on its own app.
  app = await makeApp({ DEV_INBOX_ALLOW_STAFF: 'true' })
})
afterAll(async () => app.close())
afterEach(() => {
  vi.useRealTimers()
})

/** Freeze only Date (pg and fastify timers keep running). */
function setClock(iso: string | number) {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(iso))
}

const requestOtp = (phone: string, remoteAddress?: string) =>
  app.inject({ method: 'POST', url: '/api/auth/otp/request', payload: { phone }, ...(remoteAddress ? { remoteAddress } : {}) })

async function inboxCode(phone: string) {
  const res = await app.inject({ method: 'GET', url: `/api/dev/sms-inbox?phone=${encodeURIComponent(phone)}`, headers: { 'x-mock-inbox-pin': PIN } })
  expect(res.statusCode).toBe(200)
  const body = res.json().message.body as string
  return body.match(/\b\d{5,6}\b/)![0]
}

const verify = (payload: { challengeId: string; phone: string; code: string }, headers: Record<string, string> = {}) =>
  app.inject({ method: 'POST', url: '/api/auth/otp/verify', payload, headers })

/** Full OTP login; returns verify response plus ready auth headers. */
async function login(phone = PHONE, headers: Record<string, string> = {}) {
  const r = await requestOtp(phone)
  expect(r.statusCode).toBe(202)
  const code = await inboxCode(phone)
  const res = await verify({ challengeId: r.json().challengeId, phone, code }, headers)
  expect(res.statusCode).toBe(200)
  const sid = res.cookies.find((c) => c.name === 'bx_sid')!.value
  const csrf = res.json().csrfToken as string
  return { res, sid, csrf, auth: { cookie: `bx_sid=${sid}; bx_csrf=${csrf}`, 'x-csrf-token': csrf, origin: ORIGIN } }
}

describe('POST /api/auth/otp/request', () => {
  it('returns 202 with challenge info, stores only an HMAC and sends a Persian mock SMS', async () => {
    const res = await requestOtp('09121234567')
    expect(res.statusCode).toBe(202)
    const body = res.json()
    expect(body).toMatchObject({ expiresIn: 120, resendIn: 60, length: 6 })
    expect(await inboxCode(PHONE)).toMatch(/^\d{6}$/)
    const [ch] = await testDb.select().from(otpChallenges).where(eq(otpChallenges.id, body.challengeId))
    expect(ch!.phoneE164).toBe(PHONE)
    const code = await inboxCode(PHONE)
    expect(ch!.codeHash).not.toContain(code)
    expect(ch!.codeHash).toMatch(/^[0-9a-f]{64}$/)
    const [sms] = await testDb.select().from(smsOutbox)
    expect(sms!.body).toContain('کد ورود')
    expect(sms!.provider).toBe('mock-sms')
  })

  it('normalises Persian digits and +98 spellings to the same E.164 number', async () => {
    const { res } = await login('۰۹۱۲۳۴۵۶۷۸۹')
    expect(res.json().user.phone).toBe('+989123456789')
    setClock(Date.now() + 61_000)
    const again = await login('+98 912 345 6789')
    expect(again.res.json().user.id).toBe(res.json().user.id)
  })

  it('rejects an invalid phone with 422 INVALID_PHONE', async () => {
    const res = await requestOtp('02112345678')
    expect(res.statusCode).toBe(422)
    expect(res.json().errorCode).toBe('INVALID_PHONE')
  })

  it('answers identically for known and unknown users', async () => {
    const known = await createUser()
    const a = await requestOtp(known.phoneE164)
    const b = await requestOtp('09351112233')
    expect(a.statusCode).toBe(b.statusCode)
    const { challengeId: _a, ...restA } = a.json()
    const { challengeId: _b, ...restB } = b.json()
    expect(restA).toEqual(restB)
    expect(Object.keys(a.json()).sort()).toEqual(Object.keys(b.json()).sort())
  })

  it('enforces the per-phone resend wait', async () => {
    setClock('2026-11-23T10:00:05Z')
    expect((await requestOtp(PHONE)).statusCode).toBe(202)
    vi.setSystemTime(new Date('2026-11-23T10:00:35Z'))
    const res = await requestOtp(PHONE)
    expect(res.statusCode).toBe(429)
    expect(res.json()).toMatchObject({ errorCode: 'RATE_LIMITED', retryAfter: 30 })
    expect(res.headers['retry-after']).toBe('30')
    vi.setSystemTime(new Date('2026-11-23T10:01:06Z'))
    expect((await requestOtp(PHONE)).statusCode).toBe(202)
  })

  it('F-14: 5 parallel requests for one phone → 1 challenge and 4 retryAfter answers', async () => {
    const res = await Promise.all(Array.from({ length: 5 }, (_, i) => requestOtp(PHONE, `10.9.0.${i}`)))
    expect(res.filter((r) => r.statusCode === 202)).toHaveLength(1)
    const waits = res.filter((r) => r.statusCode === 429)
    expect(waits).toHaveLength(4)
    for (const w of waits) expect(w.json()).toMatchObject({ errorCode: 'RATE_LIMITED', retryAfter: expect.any(Number) })
    expect(await testDb.select().from(otpChallenges)).toHaveLength(1)
    expect(await testDb.select().from(smsOutbox)).toHaveLength(1)
  })

  it('caps sends per phone per requester at 5 per hour and audits the lockout', async () => {
    const t0 = Date.parse('2026-11-23T10:00:05Z')
    setClock(t0)
    for (let i = 0; i < 5; i++) {
      vi.setSystemTime(new Date(t0 + i * 61_000))
      expect((await requestOtp(PHONE)).statusCode).toBe(202)
    }
    vi.setSystemTime(new Date(t0 + 5 * 61_000))
    const res = await requestOtp(PHONE)
    expect(res.statusCode).toBe(429)
    expect(res.json().errorCode).toBe('RATE_LIMITED')
    const audits = await testDb.select().from(auditEvents).where(eq(auditEvents.action, 'auth.rate_limited'))
    expect(audits).toHaveLength(1)
    expect(audits[0]!.metadata).toMatchObject({ phone: '0912***4567', scope: 'phoneip' })
  })

  it('F-03: 5 requests from IP A do not block a request or verify from IP B; the phone-only ceiling is 10', async () => {
    const t0 = Date.parse('2026-11-23T10:00:05Z')
    setClock(t0)
    for (let i = 0; i < 5; i++) {
      vi.setSystemTime(new Date(t0 + i * 61_000))
      expect((await requestOtp(PHONE, '10.0.0.1')).statusCode).toBe(202)
    }
    vi.setSystemTime(new Date(t0 + 5 * 61_000))
    expect((await requestOtp(PHONE, '10.0.0.1')).statusCode).toBe(429)
    const b = await requestOtp(PHONE, '10.0.0.2')
    expect(b.statusCode).toBe(202)
    const ok = await verify({ challengeId: b.json().challengeId, phone: PHONE, code: await inboxCode(PHONE) })
    expect(ok.statusCode).toBe(200)
    // more requesters: the phone-only ceiling stops the 11th send in the hour
    for (let i = 6; i < 10; i++) {
      vi.setSystemTime(new Date(t0 + i * 61_000))
      expect((await requestOtp(PHONE, `10.0.1.${i}`)).statusCode).toBe(202)
    }
    vi.setSystemTime(new Date(t0 + 10 * 61_000))
    expect((await requestOtp(PHONE, '10.0.2.1')).statusCode).toBe(429)
  })

  it('caps requests per IP at 20 per hour', async () => {
    for (let i = 0; i < 20; i++) {
      expect((await requestOtp(`0912000${String(i).padStart(4, '0')}`, '10.1.2.3')).statusCode).toBe(202)
    }
    expect((await requestOtp('09129999999', '10.1.2.3')).statusCode).toBe(429)
    expect((await requestOtp('09129999999', '10.9.9.9')).statusCode).toBe(202)
  })
})

describe('POST /api/auth/otp/verify', () => {
  it('logs in a new customer: creates user with role customer, sets cookies, audits without secrets', async () => {
    const { res, sid, csrf } = await login()
    const body = res.json()
    expect(body.mfaRequired).toBe(false)
    expect(body.user).toMatchObject({ phone: PHONE, roles: ['customer'], isStaff: false, permissions: [] })
    const sidCookie = res.cookies.find((c) => c.name === 'bx_sid')!
    expect(sidCookie).toMatchObject({ httpOnly: true, sameSite: 'Lax', path: '/' })
    const csrfCookie = res.cookies.find((c) => c.name === 'bx_csrf')!
    expect(csrfCookie.value).toBe(csrf)
    expect(csrfCookie.httpOnly).toBeFalsy()

    const [s] = await testDb.select().from(sessions).where(eq(sessions.id, sha256Hex(sid)))
    expect(s!.kind).toBe('customer')
    const roles = await testDb.select().from(userRoles)
    expect(roles.map((r) => r.role)).toEqual(['customer'])

    const [audit] = await testDb.select().from(auditEvents).where(eq(auditEvents.action, 'auth.login.success'))
    expect(audit!.metadata).toMatchObject({ phone: '0912***4567', kind: 'customer', newUser: true })
    expect(JSON.stringify(audit)).not.toContain(sid)
  })

  it('rejects a wrong code with OTP_INVALID and counts the attempt', async () => {
    const r = await requestOtp(PHONE)
    const code = await inboxCode(PHONE)
    const wrong = code === '000000' ? '111111' : '000000'
    const res = await verify({ challengeId: r.json().challengeId, phone: PHONE, code: wrong })
    expect(res.statusCode).toBe(401)
    expect(res.json()).toMatchObject({ errorCode: 'OTP_INVALID', details: { attemptsLeft: 4 } })
    const [ch] = await testDb.select().from(otpChallenges)
    expect(ch!.attempts).toBe(1)
    expect(res.cookies.find((c) => c.name === 'bx_sid')).toBeUndefined()
    const [audit] = await testDb.select().from(auditEvents).where(eq(auditEvents.action, 'auth.login.failure'))
    expect(audit!.metadata).toMatchObject({ reason: 'OTP_INVALID', phone: '0912***4567' })
  })

  it('kills the challenge after 5 attempts, even for the right code', async () => {
    const r = await requestOtp(PHONE)
    const challengeId = r.json().challengeId
    const code = await inboxCode(PHONE)
    const wrong = code === '000000' ? '111111' : '000000'
    for (let i = 0; i < 5; i++) expect((await verify({ challengeId, phone: PHONE, code: wrong })).json().errorCode).toBe('OTP_INVALID')
    const res = await verify({ challengeId, phone: PHONE, code })
    expect(res.statusCode).toBe(401)
    expect(res.json().errorCode).toBe('OTP_EXPIRED')
  })

  it('rejects an expired code', async () => {
    setClock('2026-11-23T10:00:00Z')
    const r = await requestOtp(PHONE)
    const code = await inboxCode(PHONE)
    vi.setSystemTime(new Date('2026-11-23T10:02:01Z'))
    const res = await verify({ challengeId: r.json().challengeId, phone: PHONE, code })
    expect(res.statusCode).toBe(401)
    expect(res.json().errorCode).toBe('OTP_EXPIRED')
  })

  it('refuses to reuse a consumed code (replay)', async () => {
    const r = await requestOtp(PHONE)
    const code = await inboxCode(PHONE)
    const payload = { challengeId: r.json().challengeId, phone: PHONE, code }
    expect((await verify(payload)).statusCode).toBe(200)
    const res = await verify(payload)
    expect(res.statusCode).toBe(401)
    expect(res.json().errorCode).toBe('OTP_USED')
  })

  it('does not accept a challenge for a different phone', async () => {
    const r = await requestOtp(PHONE)
    const code = await inboxCode(PHONE)
    const res = await verify({ challengeId: r.json().challengeId, phone: '09350000000', code })
    expect(res.json().errorCode).toBe('OTP_INVALID')
  })

  it('F-03: a code received before a newer request still verifies; only the last 3 challenges stay live', async () => {
    setClock('2026-11-23T10:00:00Z')
    const first = await requestOtp(PHONE)
    const firstCode = await inboxCode(PHONE)
    vi.setSystemTime(new Date('2026-11-23T10:01:01Z'))
    expect((await requestOtp(PHONE)).statusCode).toBe(202)
    const res = await verify({ challengeId: first.json().challengeId, phone: PHONE, code: firstCode })
    expect(res.statusCode).toBe(200)

    // with a 10-minute TTL, a 4th request expires the oldest of the live ones
    const long = await makeApp({ OTP_TTL_SECONDS: '600' })
    try {
      const ids: string[] = []
      const codes: string[] = []
      for (let i = 0; i < 4; i++) {
        vi.setSystemTime(new Date(Date.parse('2026-11-23T11:00:00Z') + i * 61_000))
        const r = await long.inject({ method: 'POST', url: '/api/auth/otp/request', payload: { phone: PHONE }, remoteAddress: `10.3.0.${i}` })
        ids.push(r.json().challengeId)
        codes.push(await inboxCode(PHONE))
      }
      const v = (i: number) => long.inject({ method: 'POST', url: '/api/auth/otp/verify', payload: { challengeId: ids[i]!, phone: PHONE, code: codes[i]! } })
      expect((await v(0)).json().errorCode).toBe('OTP_EXPIRED')
      expect((await v(1)).statusCode).toBe(200)
    } finally {
      await long.close()
    }
  })

  it('gives staff a staff session that still needs MFA', async () => {
    const staff = await createUser(['support_agent'])
    const { res, sid } = await login(staff.phoneE164)
    expect(res.json()).toMatchObject({ mfaRequired: true, user: { isStaff: true, mfaVerified: false, mfaEnrolled: false } })
    const [s] = await testDb.select().from(sessions).where(eq(sessions.id, sha256Hex(sid)))
    expect(s!.kind).toBe('staff')
    expect(s!.mfaVerifiedAt).toBeNull()
  })

  it('refuses blocked users', async () => {
    const blocked = await createUser(['customer'], { status: 'blocked' })
    const r = await requestOtp(blocked.phoneE164)
    const code = await inboxCode(blocked.phoneE164)
    const res = await verify({ challengeId: r.json().challengeId, phone: blocked.phoneE164, code })
    expect(res.statusCode).toBe(403)
    expect(res.json().errorCode).toBe('USER_BLOCKED')
  })

  it('rotates the session id on login (old session revoked)', async () => {
    const first = await login()
    setClock(Date.now() + 61_000)
    const second = await login(PHONE, first.auth)
    expect(second.sid).not.toBe(first.sid)
    const [old] = await testDb.select().from(sessions).where(eq(sessions.id, sha256Hex(first.sid)))
    expect(old!.revokedAt).not.toBeNull()
  })
})

describe('me, logout, profile', () => {
  it('GET /api/auth/me returns null anonymously and the user with a csrf token when logged in', async () => {
    const anon = await app.inject({ method: 'GET', url: '/api/auth/me' })
    expect(anon.json()).toEqual({ user: null, csrfToken: null })
    const { auth, csrf } = await login()
    const me = await app.inject({ method: 'GET', url: '/api/auth/me', headers: { cookie: auth.cookie } })
    expect(me.json()).toMatchObject({ csrfToken: csrf, user: { phone: PHONE, roles: ['customer'], mfaVerified: false } })
  })

  it('logout requires CSRF, then revokes the session and clears cookies', async () => {
    const { auth, sid } = await login()
    const noCsrf = await app.inject({ method: 'POST', url: '/api/auth/logout', headers: { cookie: auth.cookie } })
    expect(noCsrf.statusCode).toBe(403)
    expect(noCsrf.json().errorCode).toBe('CSRF_FAILED')

    const res = await app.inject({ method: 'POST', url: '/api/auth/logout', headers: auth })
    expect(res.statusCode).toBe(200)
    const cleared = res.cookies.find((c) => c.name === 'bx_sid')!
    expect(cleared.value).toBe('')
    const [s] = await testDb.select().from(sessions).where(eq(sessions.id, sha256Hex(sid)))
    expect(s!.revokedAt).not.toBeNull()
    const me = await app.inject({ method: 'GET', url: '/api/auth/me', headers: { cookie: auth.cookie } })
    expect(me.json().user).toBeNull()
    expect(await testDb.select().from(auditEvents).where(eq(auditEvents.action, 'auth.logout'))).toHaveLength(1)
  })

  it('PATCH /api/account/profile updates displayName with CSRF', async () => {
    const { headers, user } = await loginAs(['customer'])
    const noCsrf = await app.inject({ method: 'PATCH', url: '/api/account/profile', payload: { displayName: 'سارا' }, headers: { cookie: headers.cookie } })
    expect(noCsrf.json().errorCode).toBe('CSRF_FAILED')

    const res = await app.inject({ method: 'PATCH', url: '/api/account/profile', payload: { displayName: '  سارا  ' }, headers })
    expect(res.statusCode).toBe(200)
    expect(res.json().user.displayName).toBe('سارا')
    const [row] = await testDb.select().from(users).where(eq(users.id, user.id))
    expect(row!.displayName).toBe('سارا')
    expect(await testDb.select().from(auditEvents).where(eq(auditEvents.action, 'account.profile.update'))).toHaveLength(1)
  })

  it('F-13: a display name with a bidi override is refused with INVALID_DISPLAY_NAME and the Persian copy', async () => {
    const { headers } = await loginAs(['customer'])
    const res = await app.inject({ method: 'PATCH', url: '/api/account/profile', payload: { displayName: 'سارا‮یدمحم' }, headers })
    expect(res.statusCode).toBe(422)
    expect(res.json()).toMatchObject({ errorCode: 'INVALID_DISPLAY_NAME', messageFa: 'نام فقط می‌تواند حروف، فاصله و نیم‌فاصله داشته باشد.' })
  })

  it('profile cannot change the phone number', async () => {
    const { headers, user } = await loginAs(['customer'])
    const res = await app.inject({ method: 'PATCH', url: '/api/account/profile', payload: { displayName: 'x', phone: '09350000000' }, headers })
    expect(res.statusCode).toBe(422)
    const [row] = await testDb.select().from(users).where(eq(users.id, user.id))
    expect(row!.phoneE164).toBe(user.phoneE164)
  })

  it('profile requires a session', async () => {
    const res = await app.inject({ method: 'PATCH', url: '/api/account/profile', payload: { displayName: 'x' } })
    expect(res.statusCode).toBe(401)
  })
})

describe('F-06 launch-grade OTP limits', () => {
  it('15 wrong codes in 24 h lock the phone for 24 h (audited, RATE_LIMITED with retryAfter)', async () => {
    const t0 = Date.parse('2026-11-23T10:00:05Z')
    setClock(t0)
    const statuses: number[] = []
    for (let i = 0; i < 3; i++) {
      vi.setSystemTime(new Date(t0 + i * 3600_000)) // a fresh hour for the send caps
      const r = await requestOtp(PHONE, `10.7.0.${i}`)
      for (let k = 0; k < 5; k++) {
        const res = await verify({ challengeId: r.json().challengeId, phone: PHONE, code: '000000' === (await inboxCode(PHONE)) ? '111111' : '000000' }, {})
        statuses.push(res.statusCode)
      }
    }
    expect(statuses.slice(0, 14).every((s) => s === 401)).toBe(true)
    expect(statuses[14]).toBe(429)
    const locked = await testDb.select().from(auditEvents).where(eq(auditEvents.action, 'auth.otp.locked'))
    expect(locked).toHaveLength(1)
    expect(locked[0]!.metadata).toMatchObject({ phone: '0912***4567', failures: 15 })
    // sign-in for that phone is refused for 24 h, other phones are not
    vi.setSystemTime(new Date(t0 + 3 * 3600_000))
    const req = await requestOtp(PHONE, '10.7.1.1')
    expect(req.statusCode).toBe(429)
    expect(req.json().retryAfter).toBeGreaterThan(20 * 3600)
    expect((await requestOtp('09351234567', '10.7.1.1')).statusCode).toBe(202)
    vi.setSystemTime(new Date(t0 + 2 * 3600_000 + 24 * 3600_000 + 1000))
    expect((await requestOtp(PHONE, '10.7.1.2')).statusCode).toBe(202)
  })

  it('U-01: a failed SMS insert is logged without the code digits or the phone', async () => {
    const lines: string[] = []
    // A pool whose every query fails like a dropped connection; drizzle wraps it with the SQL and bound params.
    const dead = drizzle({ query: async () => Promise.reject(Object.assign(new Error('terminating connection due to administrator command'), { code: '57P01', severity: 'FATAL' })) } as never)
    const broken = await buildApp(testConfig(), { db: testDb, sms: new MockSmsProvider(dead as never), logStream: { write: (l) => void lines.push(l) } })
    try {
      const res = await broken.inject({ method: 'POST', url: '/api/auth/otp/request', payload: { phone: '09121239876' }, remoteAddress: '10.6.6.6' })
      expect(res.statusCode).toBe(500)
      const errLine = lines.find((l) => l.includes('unhandled error'))!
      expect(errLine).toBeDefined()
      const out = lines.join('\n')
      expect(out).not.toMatch(/9121239876|\+98912/) // phone in any spelling
      expect(out).not.toMatch(/\b\d{6}\b/) // OTP code (and no other 6-digit run)
      expect(out).not.toContain('کد ورود')
      expect(JSON.parse(errLine).err).toEqual({ type: 'Error', causeCode: '57P01' }) // name + codes only: no query text, no params
    } finally {
      await broken.close()
    }
  })

  it('global SMS budget: over SMS_HOURLY_BUDGET new sends are refused and one error is logged per hour', async () => {
    const small = await makeApp({ SMS_HOURLY_BUDGET: '2' })
    const errors: unknown[] = []
    small.addHook('onRequest', async (req) => {
      const orig = req.log.error.bind(req.log)
      req.log.error = ((...a: unknown[]) => (errors.push(a), orig(...(a as [string])))) as typeof req.log.error
    })
    try {
      const send = (phone: string) => small.inject({ method: 'POST', url: '/api/auth/otp/request', payload: { phone }, remoteAddress: `10.8.0.${phone.slice(-1)}` })
      expect((await send('09350000001')).statusCode).toBe(202)
      expect((await send('09350000002')).statusCode).toBe(202)
      const over = await send('09350000003')
      expect(over.statusCode).toBe(429)
      expect(over.json().retryAfter).toBeGreaterThan(0)
      expect((await send('09350000004')).statusCode).toBe(429)
      expect(await testDb.select().from(smsOutbox)).toHaveLength(2)
      expect(errors).toHaveLength(1)
    } finally {
      await small.close()
    }
  })
})

describe('F-05 audit growth', () => {
  const randomVerify = (remoteAddress: string) =>
    app.inject({ method: 'POST', url: '/api/auth/otp/verify', payload: { challengeId: randomUUID(), phone: PHONE, code: '12345' }, remoteAddress })

  it('100 verify posts with random challenge ids (under the per-IP limit) write 0 audit rows', async () => {
    const res = await Promise.all(Array.from({ length: 100 }, (_, i) => randomVerify(`10.5.0.${i % 4}`)))
    expect(new Set(res.map((r) => r.json().errorCode))).toEqual(new Set(['OTP_INVALID']))
    expect(await testDb.select().from(auditEvents)).toHaveLength(0)
  })

  it('verify is limited to 30 per IP per 10 minutes; the flood writes 1 audit row per window', async () => {
    const res = await Promise.all(Array.from({ length: 100 }, () => randomVerify('10.6.0.1')))
    expect(res.filter((r) => r.statusCode === 401)).toHaveLength(30)
    expect(res.filter((r) => r.statusCode === 429)).toHaveLength(70)
    const audits = await testDb.select().from(auditEvents)
    expect(audits.map((a) => a.action)).toEqual(['auth.rate_limited'])
    expect(audits[0]!.metadata).toMatchObject({ scope: 'verifyip' })
    expect((await randomVerify('10.6.0.2')).statusCode).toBe(401) // other IPs unaffected
  })

  it('prune deletes housekeeping rows older than 7 days, never audit rows', async () => {
    const old = new Date(Date.now() - 8 * 24 * 3600_000)
    await testDb.insert(rateLimitCounters).values([{ key: 'old', windowStart: old, count: 1 }, { key: 'new', windowStart: new Date(), count: 1 }])
    await testDb.insert(otpChallenges).values({ phoneE164: PHONE, codeHash: 'x', expiresAt: old, createdAt: old })
    await testDb.insert(smsOutbox).values({ phoneE164: PHONE, template: 't', body: 'b', provider: 'mock-sms', status: 's', createdAt: old })
    await testDb.insert(auditEvents).values({ action: 'x', createdAt: old })
    expect(await pruneHousekeeping(testDb)).toEqual({ rateLimitCounters: 1, otpChallenges: 1, smsOutbox: 1 })
    expect(await testDb.select().from(rateLimitCounters)).toHaveLength(1)
    expect(await testDb.select().from(auditEvents)).toHaveLength(1)
  })
})

describe('dev SMS inbox', () => {
  it('is not registered when DEV_INBOX_ENABLED is false (default)', async () => {
    const off = await makeApp({ DEV_INBOX_ENABLED: 'false' })
    try {
      const res = await off.inject({ method: 'GET', url: `/api/dev/sms-inbox?phone=${PHONE}`, headers: { 'x-mock-inbox-pin': PIN } })
      expect(res.statusCode).toBe(404)
    } finally {
      await off.close()
    }
  })

  it('answers 404 without the right PIN', async () => {
    await requestOtp(PHONE)
    const none = await app.inject({ method: 'GET', url: `/api/dev/sms-inbox?phone=${PHONE}` })
    expect(none.statusCode).toBe(404)
    const wrong = await app.inject({ method: 'GET', url: `/api/dev/sms-inbox?phone=${PHONE}`, headers: { 'x-mock-inbox-pin': 'nope-nope-nope' } })
    expect(wrong.statusCode).toBe(404)
  })

  it('throttles wrong PINs per IP (even in parallel), audits them, and right PINs do not spend the budget', async () => {
    const get = (pin: string, remoteAddress = '10.9.9.9') =>
      app.inject({ method: 'GET', url: `/api/dev/sms-inbox?phone=${PHONE}`, headers: { 'x-mock-inbox-pin': pin }, remoteAddress })
    for (let i = 0; i < 12; i++) expect((await get(PIN)).statusCode).toBe(200)
    const codes = (await Promise.all(Array.from({ length: 15 }, (_, i) => get(`wrong-pin-${i}-xx`)))).map((r) => r.statusCode)
    expect(codes.filter((c) => c === 404)).toHaveLength(10)
    expect(codes.filter((c) => c === 429)).toHaveLength(5)
    expect((await get(PIN)).statusCode).toBe(429) // locked out for this IP, even with the right PIN
    expect((await get(PIN, '10.9.9.10')).statusCode).toBe(200)
    const actions = (await testDb.select({ a: auditEvents.action }).from(auditEvents)).map((r) => r.a)
    expect(actions.filter((a) => a === 'dev_inbox.pin.failure')).toHaveLength(10)
    expect(actions.filter((a) => a === 'auth.rate_limited')).toHaveLength(1)
  })

  it('F-09: the wrong-PIN budget is 10 per 10 minutes per IP', async () => {
    setClock('2026-12-15T10:00:05Z')
    const get = (pin: string) =>
      app.inject({ method: 'GET', url: `/api/dev/sms-inbox?phone=${PHONE}`, headers: { 'x-mock-inbox-pin': pin }, remoteAddress: '10.9.8.1' })
    for (let i = 0; i < 10; i++) expect((await get(`wrong-pin-${i}-xx`)).statusCode).toBe(404)
    expect((await get(PIN)).statusCode).toBe(429)
    setClock('2026-12-15T10:09:59Z')
    expect((await get(PIN)).statusCode).toBe(429)
    setClock('2026-12-15T10:10:01Z')
    expect((await get(PIN)).statusCode).toBe(200)
  })

  it('F-09: refuses staff phones unless DEV_INBOX_ALLOW_STAFF=true (audited); customers still work', async () => {
    const staff = await createUser(['customer', 'support_agent'])
    const customer = await createUser(['customer'])
    const get = (a: FastifyInstance, phone: string) =>
      a.inject({ method: 'GET', url: `/api/dev/sms-inbox?phone=${encodeURIComponent(phone)}`, headers: { 'x-mock-inbox-pin': PIN } })
    const deny = await makeApp() // default DEV_INBOX_ALLOW_STAFF=false
    try {
      const refused = await get(deny, staff.phoneE164)
      expect(refused.statusCode).toBe(403)
      expect(refused.json().errorCode).toBe('FORBIDDEN')
      expect((await get(deny, customer.phoneE164)).statusCode).toBe(200)
    } finally {
      await deny.close()
    }
    const actions = (await testDb.select({ a: auditEvents.action }).from(auditEvents)).map((r) => r.a)
    expect(actions).toContain('dev_inbox.staff.refused')
    expect((await get(app, staff.phoneE164)).statusCode).toBe(200) // allowed
  })

  it('F-09: the request log drops the query string of /api/dev/ URLs', () => {
    expect(logReq({ method: 'GET', url: '/api/dev/sms-inbox?phone=09121234567', host: 'x' })).toEqual({ method: 'GET', url: '/api/dev/sms-inbox', host: 'x' })
    expect(logReq({ method: 'GET', url: '/api/catalog?q=1' }).url).toBe('/api/catalog?q=1')
  })

  it('returns null when nothing was sent to that phone', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/dev/sms-inbox?phone=09350000000', headers: { 'x-mock-inbox-pin': PIN } })
    expect(res.json()).toEqual({ message: null })
  })
})
