// Unit tests of the web ↔ API glue: error mapping, CSRF header, session loading, redirect safety and the
// phone normalisation the login page relies on. fetch is stubbed; no server needed.
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { normalizeIranMobile } from '@bixyshop/shared'

vi.stubGlobal('location', { search: '' }) // session.ts and fixtures read the query at import time

type Lib = typeof import('./api')
type Session = typeof import('./session')
let lib: Lib
let session: Session
beforeAll(async () => {
  lib = await import('./api')
  session = await import('./session')
})

const json = (status: number, body: unknown, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } })
const mockFetch = (...responses: (Response | Error)[]) => {
  const fn = vi.fn()
  for (const r of responses) r instanceof Error ? fn.mockRejectedValueOnce(r) : fn.mockResolvedValueOnce(r)
  vi.stubGlobal('fetch', fn)
  return fn
}
afterEach(() => {
  lib.setCsrfToken(null)
})

const staffUser = {
  id: '6f1c1d2e-8a8b-4c4d-9e9f-0a0b0c0d0e0f',
  phone: '+989121234567',
  displayName: null,
  roles: ['fulfillment_operator'],
  permissions: ['view', 'fulfil'],
  isStaff: true,
  mfaVerified: false,
  mfaEnrolled: true,
} satisfies import("@bixyshop/shared").SessionUser

describe('api()', () => {
  it('sends cookies, and the CSRF header on mutations only', async () => {
    const fetch = mockFetch(json(200, { ok: 1 }), json(200, { ok: 2 }))
    lib.setCsrfToken('csrf-abc')
    expect(await lib.api('/api/auth/me')).toEqual({ ok: 1 })
    await lib.api('/api/auth/logout', { method: 'POST', body: { a: 1 } })
    const [getInit, postInit] = fetch.mock.calls.map((c) => c[1])
    expect(getInit.credentials).toBe('include')
    expect(getInit.headers['x-csrf-token']).toBeUndefined()
    expect(postInit.headers['x-csrf-token']).toBe('csrf-abc')
    expect(postInit.headers['content-type']).toBe('application/json')
    expect(postInit.body).toBe('{"a":1}')
  })

  it('a write before the session is loaded waits for it and carries its token (QA-02)', async () => {
    const fetch = mockFetch(json(200, { user: staffUser, csrfToken: 'late-token' }), json(200, { ok: 1 }))
    await lib.api('/api/cart/quote', { method: 'POST' })
    expect(fetch.mock.calls.map((c) => c[0])).toEqual(['/api/auth/me', '/api/cart/quote'])
    expect(fetch.mock.calls[1][1].headers['x-csrf-token']).toBe('late-token')
    session.setSession(null, null)
  })

  it('maps the error body to ApiError with the server message and retryAfter', async () => {
    mockFetch(json(429, { errorCode: 'RATE_LIMITED', messageFa: 'پیام سرور', requestId: 'r1', retryAfter: 42 }))
    const e: any = await lib.api('/x', { method: 'POST' }).catch((x: any) => x)
    expect(e).toBeInstanceOf(lib.ApiError)
    expect([e.status, e.errorCode, e.messageFa, e.retryAfter, e.requestId]).toEqual([429, 'RATE_LIMITED', 'پیام سرور', 42, 'r1'])
  })

  it('falls back to the shared message and the Retry-After header', async () => {
    mockFetch(json(429, { errorCode: 'RATE_LIMITED', requestId: 'r2' }, { 'retry-after': '30' }))
    const e: any = await lib.api('/x').catch((x: any) => x)
    expect(e.messageFa).toContain('کمی بعد')
    expect(e.retryAfter).toBe(30)
  })

  it('turns a non-JSON 5xx and a network failure into readable errors', async () => {
    mockFetch(new Response('<html>bad gateway</html>', { status: 502 }), new TypeError('Failed to fetch'))
    const e1: any = await lib.api('/x').catch((x: any) => x)
    expect([e1.status, e1.errorCode]).toEqual([502, 'INTERNAL_ERROR'])
    const e2: any = await lib.api('/x').catch((x: any) => x)
    expect([e2.status, e2.errorCode, e2.messageFa]).toEqual([0, 'NETWORK', lib.NETWORK_MESSAGE_FA])
    expect(lib.errorMessage(e2)).toBe(lib.NETWORK_MESSAGE_FA)
    expect(lib.errorMessage(new Error('x'))).toContain('خطایی رخ داد')
  })
})

describe('session', () => {
  it('loads /auth/me once, keeps the CSRF token, and maps staff only after MFA', async () => {
    const fetch = mockFetch(json(200, { user: staffUser, csrfToken: 'tok' }), json(200, { ok: true }))
    expect(await session.loadSession(true)).toEqual(staffUser)
    await session.loadSession()
    expect(fetch).toHaveBeenCalledTimes(1)
    expect(session.customer.value).toEqual({ phone: '0912 123 4567', verification: 'none' }) // unknown until the level is loaded
    expect(session.staff.value).toBeNull() // MFA not passed: panels stay closed
    expect(session.can('view')).toBe(false)

    session.setSession({ ...staffUser, mfaVerified: true }, 'tok')
    expect(session.staff.value).toMatchObject({ name: '0912 123 4567', role: 'همکار انجام سفارش', roleShort: 'انجام سفارش', panelTitle: 'پنل همکاران', permissions: ['view', 'fulfil'] })
    expect(session.can('fulfil')).toBe(true)
    expect(session.can('settings')).toBe(false)

    await session.logout()
    expect(fetch.mock.calls[1][1].headers['x-csrf-token']).toBe('tok')
    expect(session.me.value).toBeNull()
    expect(session.customer.value).toBeNull()
  })

  it('takes the level chip and the navigation counts from the server (QA-06, QA-23)', async () => {
    session.setSession({ ...staffUser, mfaVerified: true }, 'tok')
    mockFetch(json(200, { level: 2, request: null, levels: [] }), json(200, { queue: { open: 4 }, alerts: [{}] }))
    await session.loadVerification()
    expect(session.customer.value?.verification).toBe('l1')
    await session.loadAdminBadges()
    expect(session.adminBadges).toEqual({ queue: 4, verification: 0, tickets: 0, notifications: 1 })
    session.setSession(null, null)
    expect(session.adminBadges.queue).toBe(0)
  })

  it('treats a failed load as signed out and retries next time', async () => {
    const fetch = mockFetch(new TypeError('down'), json(200, { user: null, csrfToken: null }))
    expect(await session.loadSession(true)).toBeNull()
    expect(await session.loadSession()).toBeNull()
    expect(fetch).toHaveBeenCalledTimes(2)
  })

  it('safeNext only allows same-site paths', () => {
    expect(session.safeNext('/admin/queue')).toBe('/admin/queue')
    expect(session.safeNext('//evil.example')).toBe('/account')
    expect(session.safeNext('/\\evil.example')).toBe('/account')
    expect(session.safeNext('https://evil.example', '/admin')).toBe('/admin')
    expect(session.safeNext(['/a'])).toBe('/account')
    expect(session.safeNext(undefined)).toBe('/account')
  })

  it('login phone input: Persian/Latin digits and every prefix normalise, then display like the boards', () => {
    for (const input of ['۰۹۱۲ ۱۲۳ ۴۵۶۷', '09121234567', '+98 912 123 4567', '00989121234567', '9121234567', '٠٩١٢١٢٣٤٥٦٧']) {
      const e164 = normalizeIranMobile(input)
      expect(e164, input).toBe('+989121234567')
      expect(session.displayPhone(e164!)).toBe('0912 123 4567')
    }
    expect(normalizeIranMobile('0812345678')).toBeNull()
  })
})

describe('formatToman (F-04)', () => {
  let formatToman: typeof import('./format').formatToman
  beforeAll(async () => {
    ;({ formatToman } = await import('./format'))
  })
  afterEach(() => {
    vi.unstubAllEnvs()
  })

  it('groups with «٬», Persian digits, keeps the sign as U+2212', () => {
    expect(formatToman(125000)).toBe('۱۲۵٬۰۰۰')
    expect(formatToman('125000')).toBe('۱۲۵٬۰۰۰')
    expect(formatToman('-5000')).toBe('−۵٬۰۰۰')
    expect(formatToman(-5000)).toBe('−۵٬۰۰۰')
    expect(formatToman(0)).toBe('۰')
    expect(formatToman('-0')).toBe('۰')
    expect(formatToman(null)).toBe('')
  })

  it('accepts Persian and Arabic digits in strings', () => {
    expect(formatToman('۱۲۵۰۰۰')).toBe('۱۲۵٬۰۰۰')
    expect(formatToman('١٢٥٠٠٠')).toBe('۱۲۵٬۰۰۰')
  })

  it('beyond 2^53: bigint and long strings are exact; unsafe numbers are refused', () => {
    expect(formatToman(2n ** 53n + 1n)).toBe('۹٬۰۰۷٬۱۹۹٬۲۵۴٬۷۴۰٬۹۹۳')
    expect(formatToman('9007199254740993')).toBe('۹٬۰۰۷٬۱۹۹٬۲۵۴٬۷۴۰٬۹۹۳')
    expect(() => formatToman(2 ** 53)).toThrow(/whole toman/)
  })

  it('decimals and text throw in dev (no silent rounding or digit mangling)', () => {
    for (const bad of ['125000.50', 1234.5, '12a', '', NaN, Infinity, '1,000']) expect(() => formatToman(bad as never)).toThrow(/whole toman/)
  })

  it('shows «—» for them in production', () => {
    vi.stubEnv('DEV', false)
    expect(formatToman('125000.50')).toBe('—')
    expect(formatToman(1234.5)).toBe('—')
    expect(formatToman(125000)).toBe('۱۲۵٬۰۰۰')
  })
})

describe('customer-data gate (F-11)', () => {
  it('the web gate is the shared canOnCustomer, for every staff role', async () => {
    const { ROLES, canOnCustomer, permissionsFor } = await import('@bixyshop/shared')
    for (const role of ROLES.filter((r) => r !== 'customer')) {
      const permissions = permissionsFor([role])
      session.setSession({ ...staffUser, roles: [role], permissions, mfaVerified: true }, 'tok')
      for (const action of ['view', 'wallet', 'level', 'fullPhone'] as const) {
        expect(session.canCustomer(action), `${role} ${action}`).toBe(canOnCustomer(permissions, action))
      }
    }
    expect(session.canCustomer('view')).toBe(true) // super_admin, last in ROLES
    session.setSession(null, null)
    expect(session.canCustomer('view')).toBe(false)
  })
})

describe('order chips', () => {
  it('an unpaid row has no fulfilment chip (QA-28)', async () => {
    const { lineChip, orderChip } = await import('./orders')
    expect(lineChip('awaiting_payment')).toBeNull()
    expect(orderChip([{ status: 'awaiting_payment' }])).toBeNull()
    expect(lineChip('queued')).toBe('queue')
  })
})

describe('store search (S-02)', () => {
  const games = [
    { slug: 'pubg-mobile', name: 'PUBG Mobile', faName: 'پابجی موبایل', meta: '', categories: [] },
    { slug: 'clash-royale', name: 'Clash Royale', faName: 'کلش رویال', meta: '', categories: [] },
  ]
  it('matches Persian and Latin names, folds ي/ك, case and ZWNJ', async () => {
    const { matchGames } = await import('./catalog')
    expect(matchGames(games, 'پابجی').map((g) => g.slug)).toEqual(['pubg-mobile'])
    expect(matchGames(games, 'PUBG').map((g) => g.slug)).toEqual(['pubg-mobile'])
    expect(matchGames(games, 'پابجي').map((g) => g.slug)).toEqual(['pubg-mobile']) // Arabic yeh
    expect(matchGames(games, 'كلش').map((g) => g.slug)).toEqual(['clash-royale']) // Arabic kaf
    expect(matchGames(games, 'zzz')).toEqual([])
    expect(matchGames(games, '  ')).toEqual([])
  })
})
