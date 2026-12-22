// BIXY-07 integration tests (real PostgreSQL, deterministic mocks): role-filtered overview, margin report and CSV,
// emergency switches, operational alerts (fire once, dedupe, scope, ack), the SMS job's retry / backoff / dead letter,
// staff management (invite, role, deactivate, MFA reset) with its guards, vendor matrix two-person approval, the
// closed launch gate, config refusals and the customer's data export / deletion request. Amounts are test values.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type { FastifyInstance } from 'fastify'
import { eq } from 'drizzle-orm'
import { buildApp } from '../../app'
import { loadConfig } from '../../config'
import { auditEvents, categories, notifications, opsAlerts, orderLines, refunds, providerHealth, sessions, smsOutbox, staffMfa, supportTickets, userRoles, users } from '../../db/schema'
import type { SmsProvider } from '../../core/sms'
import { createUser, loginAs, testConfig, testDb } from '../../../test/helpers'
import { MockPaymentProvider } from '../payments/provider'
import { SMS_MAX_ATTEMPTS, flushNotifications, smsBackoffMs } from '../orders/service'
import { sweepOps, tehranDay } from './service'

let app: FastifyInstance
beforeAll(async () => {
  app = await buildApp(testConfig(), { db: testDb, payments: new MockPaymentProvider() })
})
afterAll(async () => {
  await app.close()
})
beforeEach(async () => {
  await testDb.insert(categories).values([{ slug: 'mobile-games', titleFa: 'بازی موبایل', sort: 1 }])
})

type H = Record<string, string>
const call = (method: 'GET' | 'POST' | 'PATCH' | 'PUT', url: string, headers: H = {}, payload?: unknown) => app.inject({ method, url, headers, ...(payload !== undefined ? { payload: payload as object } : {}) })
const ok = async (p: ReturnType<typeof call>, status = 200) => {
  const r = await p
  expect(r.statusCode, r.body).toBe(status)
  return r.json()
}
const future = (days = 90) => new Date(Date.now() + days * 86_400_000).toISOString()

let seq = 0
/** A sellable BULK_COST code package: 4 codes bought for 80,000 IRR (20,000 per unit), 20 % target margin → 25,000 IRR. */
async function sellable(units = 4) {
  const cm = await loginAs(['catalog_manager'])
  const boss = await loginAs(['super_admin'])
  const g = (await ok(call('POST', '/api/admin/products', cm.headers, { nameFa: 'بازی', nameEn: `Ops Arena ${++seq}`, unitName: 'سکه', categories: ['mobile-games'], platforms: ['mobile'], regions: ['global'], status: 'published' }), 201)).game
  const s = (await ok(call('POST', '/api/admin/suppliers', cm.headers, { name: `تأمین ${seq}`, kind: 'distributor', provenance: 'قرارداد آزمایشی' }), 201)).supplier
  const p = (await ok(call('POST', `/api/admin/products/${g.id}/packages`, boss.headers, { label: `P${seq}`, platform: 'mobile', region: 'global', fulfillmentType: 'code', etaMinutes: 30, priceMode: 'fixed', priceIrr: '30000' }), 201)).package
  const rv = (await ok(call('POST', `/api/admin/packages/${p.id}/reviews`, cm.headers, { supplierId: s.id, publisherTermsRef: 'T', evidenceRef: 'E', supplyPath: 'S', fulfillmentType: 'code', regions: ['global'], platforms: ['mobile'], pspCategoryAccepted: true, reviewDueAt: future() }), 201)).review
  await ok(call('POST', `/api/admin/reviews/${rv.id}/decision`, boss.headers, { decision: 'approved' }))
  await ok(call('POST', '/api/admin/inventory/batches', cm.headers, { packageId: p.id, supplierId: s.id, currency: 'IRR', amountPaid: String(20000 * units), fees: '0', unitsReceived: units, invoiceRef: `INV-${seq}`, region: 'global', purchasedAt: new Date().toISOString(), codes: Array.from({ length: units }, (_, i) => `OPS-${seq}-${i}-SECRETCODE`) }), 201)
  await ok(call('PUT', `/api/admin/pricing/packages/${p.id}/rule`, boss.headers, { reason: 'test', mode: 'BULK_COST', params: { targetMarginBp: 2000 } }), 201)
  await ok(call('PATCH', `/api/admin/packages/${p.id}`, cm.headers, { listed: true }))
  return { cm, boss, g, p: p as { id: string; label: string } }
}
async function buy(h: H, packageId: string) {
  await ok(call('POST', '/api/cart/lines', h, { packageId, quantity: 1, fields: {} }), 201)
  const quote = (await ok(call('POST', '/api/cart/quote', h), 201)).quote
  const order = (await ok(call('POST', '/api/orders', h, { quoteId: quote.id }), 201)).order
  const pay = await ok(call('POST', '/api/payments/start', h, { orderId: order.id }), 201)
  const authority = new URL(pay.redirectUrl, 'http://x').searchParams.get('authority')!
  await ok(call('POST', `/api/payments/mock/${authority}/complete`, h, { outcome: 'success' }))
  return order as { id: string; number: number; totalIrr: string }
}

describe('overview and reports', () => {
  it('shows each section only to the roles that act on it; figures in IRR from paid orders and the actual batch cost', async () => {
    const w = await sellable()
    const c = await loginAs(['customer'])
    const o = await buy(c.headers, w.p.id)
    expect(o.totalIrr).toBe('25000')
    // A code line was shown to the customer: the CSV must never carry it.
    const code = (await ok(call('POST', `/api/orders/${o.id}/lines/1/code`, c.headers))).codes[0] as string

    const fin = await loginAs(['finance_admin'])
    const d = await ok(call('GET', '/api/admin/dashboard?range=today', fin.headers))
    expect(d.range).toEqual({ from: tehranDay(new Date()), to: tehranDay(new Date()) })
    expect(d.sales).toMatchObject({ orders: 1, grossIrr: '25000', refundsIrr: '0', netIrr: '25000', expectedMarginIrr: '5000', costUnknownUnits: 0 })
    expect(d.refunds).toEqual({ requested: 0 })
    expect(d).not.toHaveProperty('tickets')
    expect(d).not.toHaveProperty('kyc')
    expect(d).not.toHaveProperty('lowStock')

    const agent = await ok(call('GET', '/api/admin/dashboard', (await loginAs(['support_agent'])).headers))
    expect(agent).toHaveProperty('tickets')
    for (const k of ['sales', 'refunds', 'queue', 'kyc', 'lowStock', 'providersDown']) expect(agent).not.toHaveProperty(k)
    const ful = await ok(call('GET', '/api/admin/dashboard', (await loginAs(['fulfillment_operator'])).headers))
    expect(ful.queue).toEqual({ open: 0, unassigned: 0, overdue: 0, followup: 0 })
    expect(ful).not.toHaveProperty('sales')
    const boss = await ok(call('GET', '/api/admin/dashboard?range=week', w.boss.headers))
    for (const k of ['sales', 'queue', 'kyc', 'tickets', 'refunds', 'lowStock', 'providersDown']) expect(boss).toHaveProperty(k)
    expect(boss.lowStock).toEqual([expect.objectContaining({ id: w.p.id, available: 3, threshold: 5 })])

    for (const group of ['package', 'game', 'batch'] as const) {
      const r = await ok(call('GET', `/api/admin/reports/margin?group=${group}&range=month`, fin.headers))
      expect(r.rows, group).toEqual([expect.objectContaining({ orders: 1, units: 1, revenueIrr: '25000', expectedMarginIrr: '5000', marginBp: 2000 })])
    }
    expect((await ok(call('GET', '/api/admin/reports/margin?group=batch', fin.headers))).rows[0].unitCostIrr).toBe('20000')
    expect((await ok(call('GET', '/api/admin/reports/margin?q=nothing-matches', fin.headers))).rows).toEqual([])
    const csv = await call('GET', '/api/admin/reports/margin?group=package&format=csv', fin.headers)
    expect(csv.statusCode).toBe(200)
    expect(csv.headers['content-type']).toMatch(/text\/csv/)
    expect(csv.body).toContain('revenue_irr')
    expect(csv.body).toContain('"25000"')
    expect(csv.body).not.toContain(code)
    expect(csv.body).not.toContain(c.user.phoneE164.slice(-7))
    expect(JSON.stringify(await testDb.select().from(auditEvents).where(eq(auditEvents.action, 'report.export')))).toContain('margin:package')

    // Permission boundaries: support has no money view; customers and unverified staff sessions get nothing.
    expect((await call('GET', '/api/admin/reports/margin', (await loginAs(['support_agent'])).headers)).statusCode).toBe(403)
    expect((await call('GET', '/api/admin/reports/margin', (await loginAs(['pricing_manager'])).headers)).statusCode).toBe(200)
    expect((await call('GET', '/api/admin/dashboard', c.headers)).statusCode).toBe(403)
    expect((await call('GET', '/api/admin/dashboard')).statusCode).toBe(401)
    const noMfa = await call('GET', '/api/admin/dashboard', (await loginAs(['super_admin'], { mfa: false })).headers)
    expect(noMfa.json().errorCode).toBe('MFA_REQUIRED')
    const customerSession = await call('GET', '/api/admin/dashboard', (await loginAs(['super_admin'], { kind: 'customer', mfa: true })).headers)
    expect(customerSession.statusCode).toBe(403)
    expect((await call('GET', '/api/admin/reports/margin?from=2026-12-10&to=2026-01-01', fin.headers)).statusCode).toBe(422)
    // Impossible calendar days are a validation error, never a SQL error (500).
    for (const bad of ['2026-02-30', '2026-13-01', '2026-99-99']) {
      expect((await call('GET', `/api/admin/dashboard?from=${bad}`, fin.headers)).statusCode, bad).toBe(422)
      expect((await call('GET', `/api/admin/reports/margin?to=${bad}&format=csv`, fin.headers)).statusCode, bad).toBe(422)
    }

    // A fully refunded delivered line: revenue nets to 0 and the sunk cost shows as a loss in every view.
    const [line] = await testDb.select().from(orderLines).where(eq(orderLines.orderId, o.id))
    await testDb.insert(refunds).values({ orderId: o.id, lineId: line!.id, amountIrr: 25000n, reason: 'test', status: 'approved', decidedAt: new Date() })
    const after = await ok(call('GET', '/api/admin/dashboard?range=today', fin.headers))
    expect(after.sales).toMatchObject({ grossIrr: '25000', refundsIrr: '25000', netIrr: '0', expectedMarginIrr: '-20000' })
    for (const group of ['package', 'game', 'batch'] as const) {
      const r = await ok(call('GET', `/api/admin/reports/margin?group=${group}&range=month`, fin.headers))
      expect(r.rows, group).toEqual([expect.objectContaining({ revenueIrr: '25000', refundsIrr: '25000', netIrr: '0', expectedMarginIrr: '-20000', marginBp: -8000 })])
    }
  })
})

describe('emergency switches', () => {
  it('a sale pause closes the store, quote and checkout; a checkout pause refuses orders and payment starts only', async () => {
    const w = await sellable()
    const c = await loginAs(['customer'])
    const put = (h: H, body: object) => call('PUT', '/api/admin/settings/modules', h, { reason: 'آزمون توقف', ...body })
    expect((await put((await loginAs(['finance_admin'])).headers, { salePaused: true })).statusCode).toBe(403)
    expect((await put(w.boss.headers, { referral: true })).json().details.reason).toBe('RULES_UNDEFINED')

    await ok(put(w.boss.headers, { salePaused: true }))
    const pkg = (await ok(call('GET', `/api/games/${w.g.slug}`))).game.packages[0]
    expect(pkg).toMatchObject({ purchasable: false, reasons: ['CHECKOUT_CLOSED'] })
    await ok(call('POST', '/api/cart/lines', c.headers, { packageId: w.p.id, quantity: 1, fields: {} }), 201)
    expect((await call('POST', '/api/cart/quote', c.headers)).json()).toMatchObject({ errorCode: 'NOT_PURCHASABLE' })
    expect(await testDb.select().from(opsAlerts).where(eq(opsAlerts.kind, 'sale_paused'))).toHaveLength(1)

    await ok(put(w.boss.headers, { salePaused: false, checkoutPaused: true }))
    const quote = (await ok(call('POST', '/api/cart/quote', c.headers), 201)).quote
    const paused = await call('POST', '/api/orders', c.headers, { quoteId: quote.id })
    expect(paused.statusCode).toBe(503)
    expect(paused.json().errorCode).toBe('CHECKOUT_PAUSED')

    await ok(put(w.boss.headers, { checkoutPaused: false }))
    const order = (await ok(call('POST', '/api/orders', c.headers, { quoteId: quote.id }), 201)).order
    await ok(put(w.boss.headers, { checkoutPaused: true }))
    expect((await call('POST', '/api/payments/start', c.headers, { orderId: order.id })).statusCode).toBe(503)
    await ok(put(w.boss.headers, { checkoutPaused: false }))
    expect((await call('POST', '/api/payments/start', c.headers, { orderId: order.id })).statusCode).toBe(201)

    const audit = await testDb.select().from(auditEvents).where(eq(auditEvents.action, 'ops.switches.change'))
    expect(audit).toHaveLength(5)
    expect(audit[0]!.metadata).toMatchObject({ before: { salePaused: false }, after: { salePaused: true }, reason: 'آزمون توقف' })
  })
})

describe('operational alerts', () => {
  it('fire once per event, reach only the roles concerned (critical ones by SMS), and are acknowledged once', async () => {
    const w = await sellable(1) // 1 unit ≤ threshold 5: low stock
    await testDb.insert(providerHealth).values({ provider: 'mock-kyc', kind: 'kyc', status: 'down', detail: 'test' }).onConflictDoUpdate({ target: providerHealth.provider, set: { status: 'down' } })
    expect((await sweepOps(testDb)).raised).toBeGreaterThanOrEqual(2)
    expect((await sweepOps(testDb)).raised).toBe(0) // the second sweep is inert
    const rows = await testDb.select().from(opsAlerts)
    expect(rows.filter((a) => a.kind === 'low_stock')).toHaveLength(1)
    expect(rows.find((a) => a.kind === 'low_stock')!.text).toContain('به ۱ رسید') // QA-16: counts in Persian digits
    const down = rows.find((a) => a.kind === 'provider_down')!
    expect(down).toMatchObject({ severity: 'critical', permission: 'settings' })
    // Critical: in-app + SMS outbox for every active super admin, once.
    expect((await testDb.select().from(notifications).where(eq(notifications.kind, 'ops_alert'))).length).toBe(1)

    const agent = await loginAs(['support_agent'])
    expect((await ok(call('GET', '/api/admin/dashboard', agent.headers))).alerts).toEqual([])
    const low = rows.find((a) => a.kind === 'low_stock')!
    expect((await call('POST', `/api/admin/ops/alerts/${low.id}/ack`, agent.headers)).statusCode).toBe(404)
    const kinds = (await ok(call('GET', '/api/admin/dashboard', w.cm.headers))).alerts.map((a: { kind: string }) => a.kind)
    expect(kinds).toEqual(['low_stock'])
    await ok(call('POST', `/api/admin/ops/alerts/${low.id}/ack`, w.cm.headers))
    expect((await call('POST', `/api/admin/ops/alerts/${low.id}/ack`, w.cm.headers)).json().details.reason).toBe('ALREADY_ACKNOWLEDGED')

    // Support backlog: five tickets past their first-response deadline → one desk alert this hour.
    const cust = await createUser()
    await testDb.insert(supportTickets).values(Array.from({ length: 5 }, () => ({ userId: cust.id, channel: 'web', category: 'other', subject: 's', firstResponseDueAt: new Date(Date.now() - 60_000) })))
    await sweepOps(testDb)
    await sweepOps(testDb)
    expect(await testDb.select().from(opsAlerts).where(eq(opsAlerts.kind, 'support_backlog'))).toHaveLength(1)
    expect((await ok(call('GET', '/api/admin/dashboard', agent.headers))).alerts.map((a: { kind: string }) => a.kind)).toEqual(['support_backlog'])
  })
})

describe('SMS outbox job', () => {
  it('retries a failed send with exponential backoff, then keeps it as a dead letter with one alert', async () => {
    const u = await createUser()
    await testDb.insert(notifications).values({ userId: u.id, kind: 'order_paid', body: 'test body' })
    let fail = true
    const refs: (string | undefined)[] = []
    const sms: SmsProvider = { name: 'flaky', reportHealth: async () => {}, send: async (m) => { refs.push(m.ref); if (fail) throw new Error('provider timeout +989121234567') } }
    let now = Date.now()
    for (let i = 1; i <= SMS_MAX_ATTEMPTS; i++) {
      expect(await flushNotifications(testDb, sms, new Date(now))).toBe(0)
      const [n] = await testDb.select().from(notifications).where(eq(notifications.userId, u.id))
      expect(n!.smsAttempts).toBe(i)
      expect(n!.smsError).toBe('Error') // the error name only, never its message (it may hold the phone)
      // Not due before the backoff: an early flush does nothing.
      if (i < SMS_MAX_ATTEMPTS) {
        expect(n!.smsNextAt!.getTime()).toBe(now + smsBackoffMs(i))
        await flushNotifications(testDb, sms, new Date(now + 1000))
        expect((await testDb.select().from(notifications).where(eq(notifications.userId, u.id)))[0]!.smsAttempts).toBe(i)
        now += smsBackoffMs(i)
      } else expect(n!.smsDeadAt).not.toBeNull()
    }
    fail = false
    expect(await flushNotifications(testDb, sms, new Date(now + 86_400_000))).toBe(0) // dead letters are not retried
    expect(await testDb.select().from(opsAlerts).where(eq(opsAlerts.kind, 'sms_dead_letter'))).toHaveLength(1)

    await testDb.insert(notifications).values({ userId: u.id, kind: 'order_paid', body: 'second' })
    expect(await flushNotifications(testDb, sms)).toBe(1)
    // Every attempt carries the row id, the idempotency reference a live adapter must forward (at-least-once job).
    expect(new Set(refs).size).toBe(2)
    expect(refs.every((r) => /^[0-9a-f-]{36}$/.test(r ?? ''))).toBe(true)
  })
})

describe('staff management (F-UI-01)', () => {
  it('invites with a one-time enrollment code, changes role, resets MFA and deactivates, with the guards', async () => {
    const boss = await loginAs(['super_admin'])
    const fin = await loginAs(['finance_admin'])
    const invite = (h: H, body: object) => call('POST', '/api/admin/staff/invitations', h, { name: 'همکار تازه', role: 'support_agent', ...body })
    expect((await invite(fin.headers, { phone: '09351112233' })).statusCode).toBe(403)
    expect((await invite(boss.headers, { phone: '1234567890' })).json().errorCode).toBe('INVALID_PHONE')

    const inv = await ok(invite(boss.headers, { phone: '۰۹۳۵۱۱۱۲۲۳۳' }), 201) // Persian digits are normalised
    expect(inv.enrollmentCode).toMatch(/\S{10,}/)
    expect(inv.staff.phone).toMatch(/^0935/)
    const [u] = await testDb.select().from(users).where(eq(users.phoneE164, '+989351112233'))
    expect((await testDb.select().from(userRoles).where(eq(userRoles.userId, u!.id))).map((r) => r.role)).toEqual(['support_agent'])
    expect((await invite(boss.headers, { phone: '09351112233' })).json().details.reason).toBe('ALREADY_STAFF')
    expect(JSON.stringify(await testDb.select().from(auditEvents))).not.toContain(inv.enrollmentCode)

    const list = (await ok(call('GET', '/api/admin/staff', boss.headers))).staff as { id: string; status: string; roles: string[] }[]
    expect(list.find((s) => s.id === u!.id)).toMatchObject({ status: 'invited', roles: ['support_agent'] })

    // Role change revokes the target's sessions; the role must be a fixed staff role.
    const target = await loginAs(['fulfillment_operator'])
    expect((await call('PATCH', `/api/admin/staff/${target.user.id}`, boss.headers, { role: 'customer' })).statusCode).toBe(422)
    await ok(call('PATCH', `/api/admin/staff/${target.user.id}`, boss.headers, { role: 'finance_admin' }))
    expect((await testDb.select().from(sessions).where(eq(sessions.id, target.session.id)))[0]!.revokedAt).not.toBeNull()
    expect((await testDb.select().from(userRoles).where(eq(userRoles.userId, target.user.id))).map((r) => r.role)).toEqual(['finance_admin'])

    // Never on yourself, never the last active super admin.
    expect((await call('PATCH', `/api/admin/staff/${boss.user.id}`, boss.headers, { role: 'support_agent' })).json().details.reason).toBe('SELF_ACTION')
    const other = await loginAs(['super_admin'])
    await ok(call('POST', `/api/admin/staff/${boss.user.id}/deactivate`, other.headers))
    expect((await call('GET', '/api/admin/staff', boss.headers)).statusCode).toBe(401) // boss's sessions ended
    await testDb.insert(staffMfa).values({ userId: target.user.id, totpSecretEnc: 'x', enrolledAt: new Date() })
    const reset = await ok(call('POST', `/api/admin/staff/${target.user.id}/reset-mfa`, other.headers))
    expect(reset.enrollmentCode).toMatch(/\S{10,}/)
    expect(await testDb.select().from(staffMfa).where(eq(staffMfa.userId, target.user.id))).toEqual([])
    const actions = (await testDb.select().from(auditEvents)).map((a) => a.action)
    for (const a of ['admin.staff.invite', 'admin.role.change', 'admin.user.block', 'auth.mfa.reset']) expect(actions).toContain(a)
    expect((await call('POST', `/api/admin/staff/${(await createUser()).id}/deactivate`, other.headers)).statusCode).toBe(404) // customers are not staff
  })

  it('two super admins removing each other at once: one wins, the last active super admin stays', async () => {
    const a = await loginAs(['super_admin'])
    const b = await loginAs(['super_admin'])
    const [ra, rb] = await Promise.all([call('POST', `/api/admin/staff/${b.user.id}/deactivate`, a.headers), call('POST', `/api/admin/staff/${a.user.id}/deactivate`, b.headers)])
    expect([ra.statusCode, rb.statusCode].sort()).toEqual([200, 409])
    expect([ra, rb].find((r) => r.statusCode === 409)!.json().details.reason).toBe('LAST_SUPER_ADMIN')
    expect((await testDb.select().from(users)).filter((u) => u.status === 'active')).toHaveLength(1)
  })
})
describe('vendor matrix and launch gate', () => {
  it('needs contract, evidence, an Iran test and a second person; the gate stays closed without live adapters', async () => {
    const a = await loginAs(['super_admin'])
    const b = await loginAs(['super_admin'])
    expect((await call('GET', '/api/admin/launch-gate', (await loginAs(['finance_admin'])).headers)).statusCode).toBe(403)
    const v = (await ok(call('POST', '/api/admin/vendors', a.headers, { kind: 'payment', name: 'PSP candidate', status: 'evaluating' }), 201)).vendor
    expect((await call('POST', `/api/admin/vendors/${v.id}/approve`, b.headers)).json().details.reason).toBe('EVIDENCE_MISSING')
    await ok(call('PATCH', `/api/admin/vendors/${v.id}`, a.headers, { contractRef: 'CONTRACT-TEST-1', evidenceRef: 'EVIDENCE-TEST-1', iranE2eTestedAt: new Date().toISOString() }))
    expect((await call('POST', `/api/admin/vendors/${v.id}/approve`, a.headers)).json().errorCode).toBe('SEPARATION_OF_DUTIES')
    expect((await ok(call('POST', `/api/admin/vendors/${v.id}/approve`, b.headers))).vendor.status).toBe('approved')

    const g = (await ok(call('GET', '/api/admin/launch-gate', a.headers))).gate
    expect(g.open).toBe(false)
    expect(g.items.find((i: { id: string }) => i.id === 'vendor:payment').status).toBe('PASS')
    for (const id of ['vendor:sms', 'vendor:kyc', 'adapter:payment', 'adapter:sms', 'adapter:kyc', 'legal', 'config']) expect(g.items.find((i: { id: string }) => i.id === id).status, id).toBe('BLOCKED')
    // An edit drops the approval: a changed contract needs a fresh second person.
    expect((await ok(call('PATCH', `/api/admin/vendors/${v.id}`, b.headers, { contractRef: 'CONTRACT-TEST-2' }))).vendor).toMatchObject({ status: 'evaluating', approvedBy: null })
  })

  it('refuses live SMS and production checkout at startup, without values in the message', () => {
    const prod = { ...process.env, NODE_ENV: 'production', COOKIE_SECURE: 'true', PUBLIC_ORIGIN: 'https://bixyshop.ir', DEV_INBOX_ENABLED: 'false', LIVE_SMS_ENABLED: 'true', PRODUCTION_CHECKOUT_ENABLED: 'true' }
    expect(() => loadConfig(prod)).toThrow(/LIVE_SMS_ENABLED: no approved SMS adapter/)
    expect(() => loadConfig(prod)).toThrow(/PRODUCTION_CHECKOUT_ENABLED: the launch gate is closed/)
  })
})

describe('privacy workflows', () => {
  it('exports the customer’s own data without codes or national code, and turns a deletion request into a ticket', async () => {
    const w = await sellable()
    const c = await loginAs(['customer'])
    const o = await buy(c.headers, w.p.id)
    const code = (await ok(call('POST', `/api/orders/${o.id}/lines/1/code`, c.headers))).codes[0] as string
    const exp = await call('GET', '/api/account/data-export', c.headers)
    expect(exp.statusCode).toBe(200)
    expect(exp.headers['content-disposition']).toMatch(/attachment/)
    const data = exp.json()
    expect(data).toMatchObject({ currency: 'IRR', profile: { phone: c.user.phoneE164 }, orders: [{ number: o.number, totalIrr: '25000' }] })
    expect(exp.body).not.toContain(code)
    expect((await call('GET', '/api/account/data-export')).statusCode).toBe(401)

    const del = await ok(call('POST', '/api/account/deletion-request', c.headers), 201)
    const [t] = await testDb.select().from(supportTickets).where(eq(supportTickets.number, del.ticket.number))
    expect(t).toMatchObject({ userId: c.user.id, subject: 'درخواست حذف داده‌های حساب', status: 'OPEN' })
    expect((await testDb.select().from(auditEvents).where(eq(auditEvents.action, 'privacy.deletion.request')))).toHaveLength(1)
    expect(await testDb.select().from(smsOutbox).where(eq(smsOutbox.body, code))).toEqual([])
  })
})
