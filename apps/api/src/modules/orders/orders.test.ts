// BIXY-05 integration tests (real PostgreSQL, deterministic mock PSP): the cart → quote → order → payment →
// fulfilment path and its guards: no PAID without verified provider proof, KYC before payment and fulfilment,
// one delivery per line, no oversell under concurrency, inert duplicate callbacks, fixed IRR prices after an FX
// update, quote/payment expiry, delayed callbacks, failed fulfilment, refunds with separation of duties.
// Amounts are arbitrary test values.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type { FastifyInstance } from 'fastify'
import { and, eq, sql } from 'drizzle-orm'
import { DEFAULT_LEVELS, DEFAULT_LIMITS } from '@bixyshop/shared'
import { buildApp } from '../../app'
import { auditEvents, categories, deliveries, inventoryUnits, kycExposures, notifications, opsAlerts, orders, refunds, riskFlags, smsOutbox, supplierBatches, suppliers, walletTransactions } from '../../db/schema'
import { loginAs, testConfig, testDb } from '../../../test/helpers'
import { MockPaymentProvider, paymentCallbackSignature } from '../payments/provider'
import { reconcilePayments } from '../payments/service'
import { walletBalance, walletPost } from '../fulfillment/service'
import { sweepOrders } from './service'
import { seedMockSale } from '../../cli/seed-mock-sale'

let app: FastifyInstance
let psp: MockPaymentProvider
beforeAll(async () => {
  psp = new MockPaymentProvider()
  app = await buildApp(testConfig(), { db: testDb, payments: psp })
})
afterAll(async () => {
  await app.close()
})
beforeEach(async () => {
  await testDb.insert(categories).values([{ slug: 'mobile-games', titleFa: 'بازی موبایل', sort: 1 }])
})

type H = Record<string, string>
const call = (method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE', url: string, headers: H = {}, payload?: unknown) =>
  app.inject({ method, url, headers, ...(payload !== undefined ? { payload: payload as object } : {}) })
const ok = async (p: ReturnType<typeof call>, status = 200) => {
  const r = await p
  expect(r.statusCode, r.body).toBe(status)
  return r.json()
}
const future = (days = 90) => new Date(Date.now() + days * 86_400_000).toISOString()

let seq = 0
async function world() {
  const cm = await loginAs(['catalog_manager'])
  const boss = await loginAs(['super_admin'])
  const g = (await ok(call('POST', '/api/admin/products', cm.headers, { nameFa: 'بازی', nameEn: `Order Arena ${++seq}`, unitName: 'سکه', categories: ['mobile-games'], platforms: ['mobile'], regions: ['global'], status: 'published' }), 201)).game
  await ok(call('POST', `/api/admin/products/${g.id}/fields`, cm.headers, { key: 'player_id', label: 'آی‌دی', type: 'number', required: true }), 201)
  const s = (await ok(call('POST', '/api/admin/suppliers', cm.headers, { name: `تأمین ${seq}`, kind: 'distributor', provenance: 'قرارداد آزمایشی' }), 201)).supplier
  /** A sellable package: approved review, listed, `units` in stock (codes for a code package). */
  const pkg = async (o: { type?: 'code' | 'player_topup'; priceIrr?: string; units?: number; usd?: { cents: string; dollar: string } } = {}) => {
    const type = o.type ?? 'player_topup'
    const price = o.usd ? { priceMode: 'usd', usdCents: o.usd.cents, dollarName: o.usd.dollar, profitPercentBp: 0, profitFixedIrr: '0' } : { priceMode: 'fixed', priceIrr: o.priceIrr ?? '1000000' }
    const p = (await ok(call('POST', `/api/admin/products/${g.id}/packages`, boss.headers, { label: `P${++seq}`, platform: 'mobile', region: 'global', fulfillmentType: type, etaMinutes: 30, ...price }), 201)).package
    const rv = (await ok(call('POST', `/api/admin/packages/${p.id}/reviews`, cm.headers, { supplierId: s.id, publisherTermsRef: 'T', evidenceRef: 'E', supplyPath: 'S', fulfillmentType: type, regions: ['global'], platforms: ['mobile'], pspCategoryAccepted: true, reviewDueAt: future() }), 201)).review
    await ok(call('POST', `/api/admin/reviews/${rv.id}/decision`, boss.headers, { decision: 'approved' }))
    const units = o.units ?? 5
    await ok(call('POST', '/api/admin/inventory/batches', cm.headers, { packageId: p.id, supplierId: s.id, currency: 'IRR', amountPaid: '100000', fees: '0', unitsReceived: units, invoiceRef: 'INV', region: 'global', purchasedAt: new Date().toISOString(), ...(type === 'code' ? { codes: Array.from({ length: units }, (_, i) => `CODE-${seq}-${i}-XYZ`) } : {}) }), 201)
    await ok(call('PATCH', `/api/admin/packages/${p.id}`, cm.headers, { listed: true }))
    return p as { id: string }
  }
  return { cm, boss, g, s, pkg }
}

/** Customer puts rows into the cart and checks out: quote then order. */
async function checkout(h: H, rows: { packageId: string; quantity?: number; fields?: Record<string, string> }[]) {
  for (const r of rows) await ok(call('POST', '/api/cart/lines', h, { packageId: r.packageId, quantity: r.quantity ?? 1, fields: r.fields ?? {} }), 201)
  const quote = (await ok(call('POST', '/api/cart/quote', h), 201)).quote
  return { quote, res: await call('POST', '/api/orders', h, { quoteId: quote.id }) }
}
const order = async (h: H, rows: Parameters<typeof checkout>[1]) => {
  const { res } = await checkout(h, rows)
  expect(res.statusCode, res.body).toBe(201)
  return res.json().order as { id: string; number: number; status: string; totalIrr: string; lines: { lineNo: number; unitPriceIrr: string; status: string }[] }
}
const start = async (h: H, orderId: string) => (await ok(call('POST', '/api/payments/start', h, { orderId }), 201)) as { paymentId: string; redirectUrl: string }
const authorityOf = (redirect: string) => new URL(redirect, 'http://x').searchParams.get('authority')!
const getOrder = async (h: H, id: string) => (await ok(call('GET', `/api/orders/${id}`, h))).order
const signed = (body: object, o: { badSig?: boolean; ts?: number } = {}) => {
  const raw = JSON.stringify(body)
  const ts = String(o.ts ?? Math.floor(Date.now() / 1000))
  const sig = paymentCallbackSignature(psp.callbackKey(app.config), ts, raw)
  return app.inject({ method: 'POST', url: '/api/webhooks/payment-provider', headers: { 'content-type': 'application/json', 'x-payment-timestamp': ts, 'x-payment-signature': o.badSig ? sig.replace(/^./, (c) => (c === 'a' ? 'b' : 'a')) : sig }, payload: raw })
}
const PLAYER = { player_id: '51234567' }

describe('happy path: code package, mock payment, one-time code', () => {
  it('cart → quote → order (stock held) → verified payment → code delivered and shown once; SMS without the code', async () => {
    const w = await world()
    const c = await loginAs(['customer'])
    const p = await w.pkg({ type: 'code', priceIrr: '2500000', units: 2 })
    const o = await order(c.headers, [{ packageId: p.id }])
    expect(o).toMatchObject({ status: 'PAYMENT_PENDING', totalIrr: '2500000', lines: [{ lineNo: 1, unitPriceIrr: '2500000', status: 'awaiting_payment' }] })
    const [b] = await testDb.select().from(supplierBatches).where(eq(supplierBatches.packageId, p.id))
    expect(b).toMatchObject({ unitsAvailable: 1, unitsReserved: 1 })

    const pay = await start(c.headers, o.id)
    expect(pay.redirectUrl).toMatch(/^\/payment\/gateway\?authority=MOCK/)
    // Starting again returns the same live attempt (no second charge).
    expect((await start(c.headers, o.id)).paymentId).toBe(pay.paymentId)
    // The redirect/result page alone proves nothing.
    expect((await ok(call('GET', `/api/payments/${pay.paymentId}`, c.headers))).payment.status).toBe('created')
    expect((await getOrder(c.headers, o.id)).status).toBe('PAYMENT_PENDING')

    const done = await ok(call('POST', `/api/payments/mock/${authorityOf(pay.redirectUrl)}/complete`, c.headers, { outcome: 'success' }))
    expect(done.redirect).toBe(`/payment/result?payment=${pay.paymentId}`)
    const after = await getOrder(c.headers, o.id)
    expect(after).toMatchObject({ status: 'DELIVERED', lines: [{ status: 'delivered', codeAvailable: true }], payments: [{ status: 'paid' }] })
    expect((await testDb.select().from(supplierBatches).where(eq(supplierBatches.packageId, p.id)))[0]).toMatchObject({ unitsAvailable: 1, unitsReserved: 0 })

    const shown = await ok(call('POST', `/api/orders/${o.id}/lines/1/code`, c.headers))
    // Someone else cannot use the mock bank page of this attempt.
    expect((await call('POST', `/api/payments/mock/${authorityOf(pay.redirectUrl)}/complete`, (await loginAs(['customer'])).headers, { outcome: 'success' })).statusCode).toBe(404)
    expect(shown.codes).toHaveLength(1)
    expect(shown.codes[0]).toMatch(/^CODE-/)
    const again = await call('POST', `/api/orders/${o.id}/lines/1/code`, c.headers)
    expect(again.statusCode).toBe(409)
    expect(again.json().errorCode).toBe('CODE_ALREADY_SHOWN')
    // Another customer cannot see the order or its code.
    const other = await loginAs(['customer'])
    expect((await call('GET', `/api/orders/${o.id}`, other.headers)).statusCode).toBe(404)
    expect((await call('POST', `/api/orders/${o.id}/lines/1/code`, other.headers)).statusCode).toBe(404)

    const sms = await testDb.select().from(smsOutbox).where(eq(smsOutbox.phoneE164, c.user.phoneE164))
    expect(sms.map((s) => s.template).sort()).toEqual(['line_delivered', 'order_paid'])
    const audit = JSON.stringify(await testDb.select().from(auditEvents))
    expect(audit).toContain('order.code.disclose')
    expect(audit + JSON.stringify(sms)).not.toContain(shown.codes[0])
  })
})

describe('payment proof', () => {
  it('only a verified provider answer pays: bad signature, NOK, wrong amount and a lost callback', async () => {
    const w = await world()
    const p = await w.pkg({ units: 10 })
    const c = await loginAs(['customer'])
    const o = await order(c.headers, [{ packageId: p.id, fields: PLAYER }])
    const pay = await start(c.headers, o.id)
    const authority = authorityOf(pay.redirectUrl)

    // Forged and stale callbacks are refused before anything happens.
    expect((await signed({ eventId: 'evt-forged-1', authority, status: 'OK' }, { badSig: true })).statusCode).toBe(401)
    expect((await signed({ eventId: 'evt-stale-01', authority, status: 'OK' }, { ts: Math.floor(Date.now() / 1000) - 3600 })).statusCode).toBe(401)
    // A genuine callback claiming OK while the bank has nothing settled: verification says pending, nothing moves.
    expect((await ok(signed({ eventId: 'evt-early-01', authority, status: 'OK' }))).status).toBe('pending')
    expect((await getOrder(c.headers, o.id)).status).toBe('PAYMENT_PENDING')

    // Wrong amount reported by the provider: refused, order back to PAYMENT_FAILED, never PAID.
    psp.complete(authority, 'wrong_amount')
    expect((await ok(signed({ eventId: 'evt-amount-1', authority, status: 'OK' }))).status).toBe('failed')
    expect((await getOrder(c.headers, o.id)).status).toBe('PAYMENT_FAILED')

    // Retry: a new attempt; the customer cancels at the gateway (NOK).
    const pay2 = await start(c.headers, o.id)
    expect(pay2.paymentId).not.toBe(pay.paymentId)
    await ok(call('POST', `/api/payments/mock/${authorityOf(pay2.redirectUrl)}/complete`, c.headers, { outcome: 'cancel' }))
    expect((await getOrder(c.headers, o.id)).status).toBe('PAYMENT_FAILED')

    // Third attempt: paid at the bank but the callback is lost; reconciliation finds it.
    const pay3 = await start(c.headers, o.id)
    await ok(call('POST', `/api/payments/mock/${authorityOf(pay3.redirectUrl)}/complete`, c.headers, { outcome: 'unknown' }))
    expect((await getOrder(c.headers, o.id)).status).toBe('PAYMENT_PENDING')
    // As in server.ts: the sweep takes the provider from the root instance (QA-01), not from this test.
    expect(app.payments).toBe(psp)
    expect(await reconcilePayments(testDb, app.payments, new Date(Date.now() + 120_000))).toBe(1)
    const after = await getOrder(c.headers, o.id)
    expect(after.status).toBe('FULFILLMENT_PENDING')
    expect(after.payments.map((x: { status: string }) => x.status)).toEqual(['failed', 'failed', 'paid'])
  })

  it('duplicate and parallel callbacks are inert: one PAID, one delivery, one stock decrement', async () => {
    const w = await world()
    const p = await w.pkg({ type: 'code', units: 3 })
    const c = await loginAs(['customer'])
    const o = await order(c.headers, [{ packageId: p.id, quantity: 2 }])
    const pay = await start(c.headers, o.id)
    const authority = authorityOf(pay.redirectUrl)
    psp.complete(authority, 'success')
    const same = { eventId: 'evt-dup-000001', authority, status: 'OK' }
    const res = await Promise.all([signed(same), signed(same), signed({ ...same, eventId: 'evt-dup-000002' }), signed({ ...same, eventId: 'evt-dup-000003' })])
    expect(res.map((r) => r.statusCode)).toEqual([200, 200, 200, 200])
    expect(res.filter((r) => r.json().duplicate)).toHaveLength(1)
    expect((await signed(same)).json().duplicate).toBe(true)
    const after = await getOrder(c.headers, o.id)
    expect(after.status).toBe('DELIVERED')
    expect(await testDb.select().from(deliveries)).toHaveLength(1)
    expect((await testDb.select().from(inventoryUnits).where(and(eq(inventoryUnits.packageId, p.id), eq(inventoryUnits.status, 'delivered')))).length).toBe(2)
    expect((await testDb.select().from(supplierBatches).where(eq(supplierBatches.packageId, p.id)))[0]).toMatchObject({ unitsAvailable: 1, unitsReserved: 0 })
    expect((await testDb.select().from(auditEvents).where(eq(auditEvents.action, 'payment.verified'))).length).toBe(1)
  })

  it('a delayed (pending) payment stays unpaid until verification settles it', async () => {
    const w = await world()
    const p = await w.pkg()
    const c = await loginAs(['customer'])
    const o = await order(c.headers, [{ packageId: p.id, fields: PLAYER }])
    const pay = await start(c.headers, o.id)
    await ok(call('POST', `/api/payments/mock/${authorityOf(pay.redirectUrl)}/complete`, c.headers, { outcome: 'pending' }))
    expect((await ok(call('GET', `/api/payments/${pay.paymentId}`, c.headers))).payment.status).toBe('pending')
    expect((await getOrder(c.headers, o.id)).status).toBe('PAYMENT_PENDING')
    // «بررسی دوباره» asks the provider again: settled now.
    expect((await ok(call('POST', `/api/payments/${pay.paymentId}/recheck`, c.headers))).payment.status).toBe('paid')
    expect((await getOrder(c.headers, o.id)).status).toBe('FULFILLMENT_PENDING')
  })
})

describe('stock and quotes', () => {
  it('parallel buyers of the last code: exactly one order holds it, nobody oversells', async () => {
    const w = await world()
    const p = await w.pkg({ type: 'code', units: 1 })
    const buyers = await Promise.all([1, 2, 3].map(() => loginAs(['customer'])))
    const quotes: string[] = []
    for (const b of buyers) {
      await ok(call('POST', '/api/cart/lines', b.headers, { packageId: p.id }), 201)
      quotes.push((await ok(call('POST', '/api/cart/quote', b.headers), 201)).quote.id)
    }
    const res = await Promise.all(buyers.map((b, i) => call('POST', '/api/orders', b.headers, { quoteId: quotes[i] })))
    expect(res.map((r) => r.statusCode).sort()).toEqual([201, 409, 409])
    expect(res.filter((r) => r.statusCode === 409).map((r) => r.json().errorCode)).toEqual(expect.arrayContaining(['OUT_OF_STOCK']))
    const [b] = await testDb.select().from(supplierBatches).where(eq(supplierBatches.packageId, p.id))
    expect(b).toMatchObject({ unitsAvailable: 0, unitsReserved: 1 })
  })

  it('idempotent checkout; a cart changed after the quote is refused; the IRR price stays fixed after an FX update', async () => {
    const w = await world()
    const rates = await loginAs(['pricing_manager'])
    const dollar = (await ok(call('POST', '/api/admin/rates/dollars', rates.headers, { name: `دلار آزمون ${seq}`, method: 'manual', rateIrr: '900000' }), 201)).series
    const p = await w.pkg({ usd: { cents: '1000', dollar: dollar.name } })
    const c = await loginAs(['customer'])
    const { quote, res } = await checkout(c.headers, [{ packageId: p.id, fields: PLAYER }])
    expect(res.statusCode, res.body).toBe(201)
    const o = res.json().order
    expect(o.totalIrr).toBe('9000000') // 10 USD × 900,000 IRR
    expect((await call('POST', '/api/orders', c.headers, { quoteId: quote.id })).json().order.id).toBe(o.id) // same quote → same order
    // The rate moves 5% while the order waits for payment: the package re-prices, the order does not.
    await ok(call('POST', '/api/admin/exchange-rates/publish', rates.headers, { seriesId: dollar.id, rateIrr: '945000', reason: 'test' }), 201)
    expect((await ok(call('GET', `/api/games/${w.g.slug}`))).game.packages.find((x: { id: string }) => x.id === p.id).priceIrr).toBe('9450000')
    const pay = await start(c.headers, o.id)
    await ok(call('POST', `/api/payments/mock/${authorityOf(pay.redirectUrl)}/complete`, c.headers, { outcome: 'success' }))
    const paid = await getOrder(c.headers, o.id)
    expect(paid).toMatchObject({ status: 'FULFILLMENT_PENDING', totalIrr: '9000000', lines: [{ unitPriceIrr: '9000000' }], payments: [{ amountIrr: '9000000', status: 'paid' }] })
    // The database refuses a price change on the order itself.
    await expect(testDb.update(orders).set({ totalIrr: 1n }).where(eq(orders.id, o.id))).rejects.toThrow()

    // A new quote, then the cart changes: the order is refused (re-quote and confirm instead).
    await ok(call('POST', '/api/cart/lines', c.headers, { packageId: p.id, fields: PLAYER }), 201)
    const q2 = (await ok(call('POST', '/api/cart/quote', c.headers), 201)).quote
    await ok(call('POST', '/api/cart/lines', c.headers, { packageId: p.id, fields: { player_id: '99887766' } }), 201)
    const r2 = await call('POST', '/api/orders', c.headers, { quoteId: q2.id })
    expect(r2.statusCode).toBe(409)
    expect(r2.json().details.reason).toBe('CART_CHANGED')
  })

  it('quote expiry before payment: the order expires, stock and KYC exposure are released, a late payment is refunded not delivered', async () => {
    const w = await world()
    const p = await w.pkg({ type: 'code', units: 1 })
    const c = await loginAs(['customer'])
    const o = await order(c.headers, [{ packageId: p.id }])
    const pay = await start(c.headers, o.id)
    expect(await testDb.select().from(kycExposures)).toHaveLength(1)
    const later = new Date(Date.now() + 16 * 60_000)
    const swept = await sweepOrders(testDb, app.sms, later)
    expect(swept.expired).toBe(1)
    expect((await getOrder(c.headers, o.id)).status).toBe('QUOTE_EXPIRED')
    expect((await testDb.select().from(supplierBatches).where(eq(supplierBatches.packageId, p.id)))[0]).toMatchObject({ unitsAvailable: 1, unitsReserved: 0 })
    expect((await testDb.select().from(kycExposures))[0]!.voidedAt).not.toBeNull()
    const again = await call('POST', '/api/payments/start', c.headers, { orderId: o.id })
    expect(again.statusCode).toBe(409)
    // The bank still reports the old attempt paid: money goes back (refund request), nothing is delivered.
    await ok(call('POST', `/api/payments/mock/${authorityOf(pay.redirectUrl)}/complete`, c.headers, { outcome: 'success' }))
    const after = await getOrder(c.headers, o.id)
    expect(after).toMatchObject({ status: 'QUOTE_EXPIRED', payments: [{ status: 'paid' }], refunds: [{ status: 'requested', amountIrr: after.totalIrr }] })
    expect(await testDb.select().from(deliveries)).toHaveLength(0)
  })
})

describe('KYC before payment and fulfilment', () => {
  it('a required level holds the order (no stock, no payment); the reviewer raises the level and the gate re-runs', async () => {
    const w = await world()
    const p = await w.pkg({ priceIrr: '50000000' })
    const cur = (await ok(call('GET', '/api/admin/kyc/policy', w.boss.headers))).policy
    await ok(call('POST', '/api/admin/kyc/policies', w.boss.headers, { baseVersion: cur.version, note: 't', levels: DEFAULT_LEVELS, limits: DEFAULT_LIMITS, outage: 'manual', rules: [{ key: 'big', name: 'بزرگ', operator: 'AND', conditions: [{ type: 'cart_total', op: 'gte', amountIrr: '10000000' }], requiredLevel: 2, mandatory: true, message: 'احراز لازم است' }] }), 201)
    const c = await loginAs(['customer'])
    const o = await order(c.headers, [{ packageId: p.id, fields: PLAYER }])
    expect(o.status).toBe('KYC_REQUIRED')
    expect((await testDb.select().from(supplierBatches).where(eq(supplierBatches.packageId, p.id)))[0]!.unitsReserved).toBe(0)
    expect(await testDb.select().from(kycExposures)).toHaveLength(0)
    const refused = await call('POST', '/api/payments/start', c.headers, { orderId: o.id })
    expect(refused.statusCode).toBe(409)
    expect(refused.json().errorCode).toBe('KYC_REQUIRED')
    // Resuming by hand changes nothing while the level is short.
    expect((await ok(call('POST', `/api/orders/${o.id}/resume`, c.headers))).order.status).toBe('KYC_REQUIRED')
    // Staff cannot fulfil it either (no paid line).
    expect((await call('POST', `/api/admin/orders/${o.number}/rows/1/claim`, w.boss.headers)).statusCode).toBe(409)

    const rev = await loginAs(['risk_reviewer'])
    await ok(call('POST', `/api/admin/customers/${c.user.id}/level`, rev.headers, { level: 2, reason: 'بررسی دستی' }))
    const resumed = await getOrder(c.headers, o.id)
    expect(resumed.status).toBe('PAYMENT_PENDING')
    expect((await testDb.select().from(supplierBatches).where(eq(supplierBatches.packageId, p.id)))[0]!.unitsReserved).toBe(1)
    const pay = await start(c.headers, o.id)
    await ok(call('POST', `/api/payments/mock/${authorityOf(pay.redirectUrl)}/complete`, c.headers, { outcome: 'success' }))
    // Level lowered after payment: fulfilment refuses until the customer has the level again.
    await ok(call('POST', `/api/admin/customers/${c.user.id}/level`, rev.headers, { level: 1, reason: 'بازبینی' }))
    const op = await loginAs(['fulfillment_operator'])
    const claim = await call('POST', `/api/admin/orders/${o.number}/rows/1/claim`, op.headers)
    expect(claim.statusCode).toBe(409)
    expect(claim.json().errorCode).toBe('KYC_REQUIRED')
  })

  it('payer mismatch raises a risk flag and holds fulfilment until a risk reviewer releases it', async () => {
    const w = await world()
    const p = await w.pkg({ type: 'code', units: 2 })
    const c = await loginAs(['customer'])
    const o = await order(c.headers, [{ packageId: p.id }])
    const pay = await start(c.headers, o.id)
    await ok(call('POST', `/api/payments/mock/${authorityOf(pay.redirectUrl)}/complete`, c.headers, { outcome: 'payer_mismatch' }))
    const held = await getOrder(c.headers, o.id)
    expect(held).toMatchObject({ status: 'FULFILLMENT_PENDING', held: true, lines: [{ status: 'queued' }] })
    expect((await testDb.select().from(riskFlags).where(eq(riskFlags.userId, c.user.id))).map((f) => f.kind)).toEqual(['payer_mismatch'])
    const fin = await loginAs(['finance_admin'])
    expect((await call('POST', `/api/admin/orders/${o.number}/release`, fin.headers, { note: 'x' })).statusCode).toBe(403) // needs verification
    const rev = await loginAs(['risk_reviewer'])
    await ok(call('POST', `/api/admin/orders/${o.number}/release`, rev.headers, { note: 'تماس با مشتری' }))
    expect((await getOrder(c.headers, o.id)).status).toBe('DELIVERED')
  })
})

describe('manual fulfilment, failures, disputes and refunds', () => {
  it('queue: first claim wins, only the assignee delivers, follow-up then retry, never delivered twice; overdue alarm', async () => {
    const w = await world()
    const p = await w.pkg()
    const c = await loginAs(['customer'])
    const o = await order(c.headers, [{ packageId: p.id, fields: PLAYER }])
    const pay = await start(c.headers, o.id)
    await ok(call('POST', `/api/payments/mock/${authorityOf(pay.redirectUrl)}/complete`, c.headers, { outcome: 'success' }))
    const [a, b] = [await loginAs(['fulfillment_operator']), await loginAs(['fulfillment_operator'])]
    const support = await loginAs(['support_agent'])
    expect((await call('GET', '/api/admin/queue', support.headers)).statusCode).toBe(403)
    expect((await call('POST', `/api/admin/orders/${o.number}/rows/1/claim`, support.headers)).statusCode).toBe(403)
    // The support agent sees the order but not the player's identifiers.
    expect((await ok(call('GET', `/api/admin/orders/${o.number}`, support.headers))).order.lines[0].fields[0].value).toBe('•••')
    const q = await ok(call('GET', '/api/admin/queue', a.headers))
    expect(q.rows).toHaveLength(1)
    expect(q.rows[0]).toMatchObject({ number: o.number, lineNo: 1, fields: [{ value: '51234567' }] })

    const race = await Promise.all([call('POST', `/api/admin/orders/${o.id}/rows/1/claim`, a.headers), call('POST', `/api/admin/orders/${o.id}/rows/1/claim`, b.headers)])
    expect(race.map((r) => r.statusCode).sort()).toEqual([200, 409])
    const [winner, loser] = race[0]!.statusCode === 200 ? [a, b] : [b, a]
    expect((await call('POST', `/api/admin/orders/${o.number}/rows/1/done`, loser.headers, {})).statusCode).toBe(403)
    await ok(call('POST', `/api/admin/orders/${o.number}/rows/1/followup`, winner.headers, { reason: 'آی‌دی پیدا نشد' }))
    const failed = await getOrder(c.headers, o.id)
    expect(failed.status).toBe('FULFILLMENT_FAILED')
    expect((await testDb.select().from(notifications).where(eq(notifications.kind, 'line_followup')))).toHaveLength(1)
    const staffView = await ok(call('GET', `/api/admin/orders/${o.number}`, a.headers))
    expect(staffView.order.events.map((e: { kind: string }) => e.kind)).toContain('incident.fulfillment_failed')
    // Retry: claim again (attempt 2) and deliver with evidence.
    await ok(call('POST', `/api/admin/orders/${o.number}/rows/1/claim`, loser.headers))
    await ok(call('POST', `/api/admin/orders/${o.number}/rows/1/done`, loser.headers, { reference: 'TOPUP-REF-1' }))
    expect((await getOrder(c.headers, o.id)).status).toBe('DELIVERED')
    expect((await call('POST', `/api/admin/orders/${o.number}/rows/1/done`, loser.headers, {})).statusCode).toBe(409)
    expect(await testDb.select().from(deliveries)).toHaveLength(1)

    // Paid-not-delivered alarm for a second paid order left in the queue past its ETA.
    const o2 = await order(c.headers, [{ packageId: p.id, fields: PLAYER }])
    const pay2 = await start(c.headers, o2.id)
    await ok(call('POST', `/api/payments/mock/${authorityOf(pay2.redirectUrl)}/complete`, c.headers, { outcome: 'success' }))
    expect((await sweepOrders(testDb, app.sms, new Date(Date.now() + 61 * 60_000))).overdue).toBe(1)
    expect((await ok(call('GET', '/api/admin/orders?tab=overdue', a.headers))).orders.map((x: { number: number }) => x.number)).toEqual([o2.number])
  })

  it('supplier outage pauses manual fulfilment; a chargeback disputes the order and pauses it', async () => {
    const w = await world()
    const p = await w.pkg()
    const c = await loginAs(['customer'])
    const o = await order(c.headers, [{ packageId: p.id, fields: PLAYER }])
    const pay = await start(c.headers, o.id)
    const authority = authorityOf(pay.redirectUrl)
    await ok(call('POST', `/api/payments/mock/${authority}/complete`, c.headers, { outcome: 'success' }))
    const op = await loginAs(['fulfillment_operator'])
    await testDb.update(suppliers).set({ status: 'suspended' }).where(eq(suppliers.id, w.s.id))
    expect((await call('POST', `/api/admin/orders/${o.number}/rows/1/claim`, op.headers)).json().details.reason).toBe('SUPPLIER_PAUSED')
    await testDb.update(suppliers).set({ status: 'active' }).where(eq(suppliers.id, w.s.id))
    expect((await ok(signed({ eventId: 'evt-chargeback-1', authority, kind: 'chargeback' }))).disputed).toBe(true)
    expect((await getOrder(c.headers, o.id)).status).toBe('DISPUTED')
    expect((await testDb.select().from(riskFlags).where(eq(riskFlags.userId, c.user.id))).map((f) => f.kind)).toEqual(['chargeback'])
    expect((await call('POST', `/api/admin/orders/${o.number}/rows/1/claim`, op.headers)).json().details.reason).toBe('ORDER_HELD')
  })

  it('refunds need authorised staff, a second person in finance, and credit the wallet exactly once (audited)', async () => {
    const w = await world()
    const p = await w.pkg({ priceIrr: '3000000' })
    const c = await loginAs(['customer'])
    const o = await order(c.headers, [{ packageId: p.id, fields: PLAYER }])
    const pay = await start(c.headers, o.id)
    await ok(call('POST', `/api/payments/mock/${authorityOf(pay.redirectUrl)}/complete`, c.headers, { outcome: 'success' }))
    const support = await loginAs(['support_agent'])
    expect((await call('POST', `/api/admin/orders/${o.number}/rows/1/refund`, support.headers, { reason: 'x' })).statusCode).toBe(403)
    expect((await call('POST', `/api/admin/orders/${o.number}/rows/1/refund`, c.headers, { reason: 'x' })).statusCode).toBe(403)
    const fin = await loginAs(['finance_admin'])
    const r = (await ok(call('POST', `/api/admin/orders/${o.number}/rows/1/refund`, fin.headers, { reason: 'مشتری منصرف شد' }), 201)).refund
    expect((await getOrder(c.headers, o.id)).status).toBe('REFUND_PENDING')
    expect((await call('POST', `/api/admin/orders/${o.number}/rows/1/refund`, fin.headers, { reason: 'دوباره' })).statusCode).toBe(409)
    const op = await loginAs(['fulfillment_operator'])
    expect((await call('POST', `/api/admin/orders/${o.number}/rows/1/claim`, op.headers)).statusCode).toBe(409) // paused while pending
    expect((await call('POST', `/api/admin/refunds/${r.id}/approve`, op.headers, {})).statusCode).toBe(403)
    expect((await call('POST', `/api/admin/refunds/${r.id}/approve`, fin.headers, {})).json().errorCode).toBe('SEPARATION_OF_DUTIES')
    const fin2 = await loginAs(['finance_admin'])
    const decided = await Promise.all([call('POST', `/api/admin/refunds/${r.id}/approve`, fin2.headers, {}), call('POST', `/api/admin/refunds/${r.id}/approve`, w.boss.headers, {})])
    expect(decided.map((x) => x.statusCode).sort()).toEqual([200, 409])
    expect(await ok(call('GET', '/api/account/wallet', c.headers))).toMatchObject({ balanceIrr: '3000000', transactions: [{ kind: 'refund', kindFa: 'برگشت وجه', amountIrr: '3000000' }] })
    expect(JSON.stringify((await ok(call('GET', '/api/account/wallet', c.headers))).transactions)).not.toContain('منصرف') // internal reason is staff-only
    expect((await getOrder(c.headers, o.id)).status).toBe('REFUNDED')
    // QA-10: the customers list shows the balance to finance only.
    const listed = async (h: H) => (await ok(call('GET', '/api/admin/customers', h))).customers.find((x: { id: string }) => x.id === c.user.id)
    expect((await listed(fin.headers)).walletBalanceIrr).toBe('3000000')
    expect((await listed((await loginAs(['support_agent'])).headers)).walletBalanceIrr).toBeNull()
    const audits = (await testDb.select().from(auditEvents).where(sql`${auditEvents.action} like 'refund.%'`)).map((a) => a.action)
    expect(audits.sort()).toEqual(['refund.approve', 'refund.request'])
    // Refund policy: only `settings` changes it; delivered lines then become ineligible.
    expect((await call('PUT', '/api/admin/settings/refund-policy', fin.headers, { deliveredRefundable: false, note: 'x' })).statusCode).toBe(403)
    await ok(call('PUT', '/api/admin/settings/refund-policy', w.boss.headers, { deliveredRefundable: false, note: 'پیش‌نویس سیاست' }))
    const p2 = await w.pkg({ type: 'code', units: 1 })
    const o2 = await order(c.headers, [{ packageId: p2.id }])
    const pay2 = await start(c.headers, o2.id)
    await ok(call('POST', `/api/payments/mock/${authorityOf(pay2.redirectUrl)}/complete`, c.headers, { outcome: 'success' }))
    expect((await call('POST', `/api/admin/orders/${o2.number}/rows/1/refund`, fin.headers, { reason: 'x' })).json().details.reason).toBe('REFUND_NOT_ELIGIBLE')
  })
})

describe('review fixes: grace, vault failures, holds, wallet concurrency', () => {
  const paidOrder = async (h: H, rows: Parameters<typeof checkout>[1], outcome = 'success') => {
    const o = await order(h, rows)
    const pay = await start(h, o.id)
    await ok(call('POST', `/api/payments/mock/${authorityOf(pay.redirectUrl)}/complete`, h, { outcome }))
    return { o, pay }
  }

  it('a payment started just before the deadline is not expired by the sweeper; it settles and delivers', async () => {
    const w = await world()
    const p = await w.pkg({ type: 'code', units: 1 })
    const c = await loginAs(['customer'])
    const o = await order(c.headers, [{ packageId: p.id }])
    await testDb.update(orders).set({ expiresAt: new Date(Date.now() + 60_000) }).where(eq(orders.id, o.id)) // one minute left
    const pay = await start(c.headers, o.id)
    await ok(call('POST', `/api/payments/mock/${authorityOf(pay.redirectUrl)}/complete`, c.headers, { outcome: 'pending' }))
    const swept = await sweepOrders(testDb, app.sms, new Date(Date.now() + 5 * 60_000))
    expect(swept.expired).toBe(0)
    expect((await getOrder(c.headers, o.id)).status).toBe('PAYMENT_PENDING')
    expect((await testDb.select().from(supplierBatches).where(eq(supplierBatches.packageId, p.id)))[0]).toMatchObject({ unitsAvailable: 0, unitsReserved: 1 })
    expect((await ok(call('POST', `/api/payments/${pay.paymentId}/recheck`, c.headers))).payment.status).toBe('paid')
    expect((await getOrder(c.headers, o.id)).status).toBe('DELIVERED')
    // Past the grace, a still-unsettled attempt no longer keeps an order alive.
    const o2 = await order(c.headers, [{ packageId: (await w.pkg()).id, fields: PLAYER }])
    const pay2 = await start(c.headers, o2.id)
    await ok(call('POST', `/api/payments/mock/${authorityOf(pay2.redirectUrl)}/complete`, c.headers, { outcome: 'unknown' }))
    expect((await sweepOrders(testDb, app.sms, new Date(Date.now() + 31 * 60_000))).expired).toBe(1)
    expect((await getOrder(c.headers, o2.id)).status).toBe('QUOTE_EXPIRED')
  })

  it('a code vault out of step fails the line (incident) but keeps the payment paid; refund works', async () => {
    const w = await world()
    const p = await w.pkg({ type: 'code', units: 2, priceIrr: '2000000' })
    const c = await loginAs(['customer'])
    const o = await order(c.headers, [{ packageId: p.id }])
    await testDb.update(inventoryUnits).set({ status: 'void' }).where(and(eq(inventoryUnits.packageId, p.id), eq(inventoryUnits.status, 'reserved')))
    const pay = await start(c.headers, o.id)
    await ok(call('POST', `/api/payments/mock/${authorityOf(pay.redirectUrl)}/complete`, c.headers, { outcome: 'success' }))
    const after = await getOrder(c.headers, o.id)
    expect(after).toMatchObject({ status: 'FULFILLMENT_FAILED', lines: [{ status: 'failed' }], payments: [{ status: 'paid' }] })
    expect(await testDb.select().from(deliveries)).toHaveLength(0)
    expect((await testDb.select().from(auditEvents).where(eq(auditEvents.action, 'fulfillment.code_failed')))).toHaveLength(1)
    // Another customer cannot read the payment.
    expect((await call('GET', `/api/payments/${pay.paymentId}`, (await loginAs(['customer'])).headers)).statusCode).toBe(404)
    const fin = await loginAs(['finance_admin'])
    const r = (await ok(call('POST', `/api/admin/orders/${o.number}/rows/1/refund`, fin.headers, { reason: 'کد معیوب' }), 201)).refund
    await ok(call('POST', `/api/admin/refunds/${r.id}/approve`, w.boss.headers, {}))
    expect((await ok(call('GET', '/api/account/wallet', c.headers))).balanceIrr).toBe('2000000')
  })

  it('refunding a held (undelivered) code line puts its codes back on sale; a dispute freezes undisclosed codes', async () => {
    const w = await world()
    const p = await w.pkg({ type: 'code', units: 2 })
    const c = await loginAs(['customer'])
    const { o } = await paidOrder(c.headers, [{ packageId: p.id }], 'payer_mismatch')
    expect((await getOrder(c.headers, o.id)).lines[0].status).toBe('queued')
    const fin = await loginAs(['finance_admin'])
    const r = (await ok(call('POST', `/api/admin/orders/${o.number}/rows/1/refund`, fin.headers, { reason: 'پرداخت‌کننده متفاوت' }), 201)).refund
    await ok(call('POST', `/api/admin/refunds/${r.id}/approve`, w.boss.headers, {}))
    expect((await testDb.select().from(supplierBatches).where(eq(supplierBatches.packageId, p.id)))[0]).toMatchObject({ unitsAvailable: 2, unitsReserved: 0 })
    expect((await testDb.select().from(inventoryUnits).where(and(eq(inventoryUnits.packageId, p.id), eq(inventoryUnits.status, 'available'))))).toHaveLength(2)

    const { o: o2, pay } = await paidOrder(c.headers, [{ packageId: p.id }])
    expect((await getOrder(c.headers, o2.id)).status).toBe('DELIVERED')
    expect((await ok(signed({ eventId: 'evt-chargeback-2', authority: authorityOf(pay.redirectUrl), kind: 'chargeback' }))).disputed).toBe(true)
    const frozen = await call('POST', `/api/orders/${o2.id}/lines/1/code`, c.headers)
    expect(frozen.statusCode).toBe(409)
    expect(frozen.json().details.reason).toBe('ORDER_HELD')
  })

  it('only the assignee (or `assign`) sends a row to follow-up', async () => {
    const w = await world()
    const p = await w.pkg()
    const c = await loginAs(['customer'])
    const { o } = await paidOrder(c.headers, [{ packageId: p.id, fields: PLAYER }])
    const [a, b] = [await loginAs(['fulfillment_operator']), await loginAs(['fulfillment_operator'])]
    await ok(call('POST', `/api/admin/orders/${o.number}/rows/1/claim`, a.headers))
    expect((await call('POST', `/api/admin/orders/${o.number}/rows/1/followup`, b.headers, { reason: 'x' })).statusCode).toBe(403)
    await ok(call('POST', `/api/admin/orders/${o.number}/rows/1/followup`, a.headers, { reason: 'آی‌دی پیدا نشد' }))
  })

  it('parallel refund approvals for one customer credit the wallet exactly (balance = sum of credits)', async () => {
    const w = await world()
    const c = await loginAs(['customer'])
    const fin = await loginAs(['finance_admin'])
    const [fin2, fin3] = [await loginAs(['finance_admin']), await loginAs(['finance_admin'])]
    const ids: string[] = []
    for (const price of ['3000000', '2000000', '1000000']) {
      const { o } = await paidOrder(c.headers, [{ packageId: (await w.pkg({ priceIrr: price })).id, fields: PLAYER }])
      ids.push((await ok(call('POST', `/api/admin/orders/${o.number}/rows/1/refund`, fin.headers, { reason: 'آزمون' }), 201)).refund.id)
    }
    const res = await Promise.all(ids.map((id, i) => call('POST', `/api/admin/refunds/${id}/approve`, [fin2, fin3, w.boss][i]!.headers, {})))
    expect(res.map((r) => r.statusCode)).toEqual([200, 200, 200])
    const wallet = await ok(call('GET', '/api/account/wallet', c.headers))
    expect(wallet.balanceIrr).toBe('6000000')
    // Each post saw the previous one: three distinct running balances ending at the total.
    const after = wallet.transactions.map((t: { balanceAfterIrr: string }) => BigInt(t.balanceAfterIrr)).sort((x: bigint, y: bigint) => (x < y ? -1 : 1))
    expect(new Set(after.map(String)).size).toBe(3)
    expect(after[2]).toBe(6000000n)
  })
})

// Owner and client answers of 2026-12-22: the wallet pays orders (alone or with the gateway) and can be topped up; a
// disputed order is paid back by the bank only.
describe('wallet payment', () => {
  const fund = (userId: string, irr: bigint) => testDb.transaction((tx) => walletPost(tx, userId, irr, { kind: 'adjust', reason: 'test' }))
  const balance = async (userId: string) => (await walletBalance(testDb, userId)).toString()
  const debits = (userId: string) => testDb.select().from(walletTransactions).where(and(eq(walletTransactions.userId, userId), eq(walletTransactions.kind, 'payment')))
  const pay = (h: H, orderId: string, method?: string) => call('POST', '/api/payments/start', h, { orderId, ...(method ? { method } : {}) })
  const bank = (h: H, redirect: string, outcome: string) => ok(call('POST', `/api/payments/mock/${authorityOf(redirect)}/complete`, h, { outcome }))

  it('wallet only: settled at once without the bank, debited once under parallel starts; too little money changes nothing', async () => {
    const w = await world()
    const p = await w.pkg({ type: 'code', priceIrr: '2500000', units: 3 })
    const c = await loginAs(['customer'])
    const o = await order(c.headers, [{ packageId: p.id }])
    await fund(c.user.id, 2_400_000n)
    const short = await pay(c.headers, o.id, 'wallet')
    expect([short.statusCode, short.json().errorCode]).toEqual([409, 'WALLET_INSUFFICIENT'])
    expect((await getOrder(c.headers, o.id))).toMatchObject({ status: 'PAYMENT_PENDING', payments: [] })
    await fund(c.user.id, 1_100_000n)

    const race = await Promise.all([pay(c.headers, o.id, 'wallet'), pay(c.headers, o.id, 'wallet')])
    expect(race.map((r) => r.statusCode).sort()).toEqual([201, 409])
    const won = race.find((r) => r.statusCode === 201)!.json()
    expect(won.redirectUrl).toBe(`/payment/result?payment=${won.paymentId}`)
    expect((await ok(call('GET', `/api/payments/${won.paymentId}`, c.headers))).payment).toMatchObject({ status: 'paid', amountIrr: '0', walletIrr: '2500000' })
    expect(await getOrder(c.headers, o.id)).toMatchObject({ status: 'DELIVERED', lines: [{ status: 'delivered', codeAvailable: true }] })
    expect(await debits(c.user.id)).toMatchObject([{ amountIrr: -2_500_000n, balanceAfterIrr: 1_000_000n, paymentId: won.paymentId, orderId: o.id }])
    expect(await balance(c.user.id)).toBe('1000000')
    const other = await loginAs(['customer'])
    expect((await pay(other.headers, o.id, 'wallet')).statusCode).toBe(404)
  })

  it('mixed: the bank gets the rest, a failed attempt takes nothing, the retry keeps the split, success debits once', async () => {
    const w = await world()
    const p = await w.pkg({ priceIrr: '3000000' })
    const c = await loginAs(['customer'])
    const o = await order(c.headers, [{ packageId: p.id, fields: PLAYER }])
    await fund(c.user.id, 1_000_000n)
    const first = await ok(pay(c.headers, o.id, 'mixed'), 201)
    expect(await ok(call('GET', `/api/payments/mock/${authorityOf(first.redirectUrl)}`, c.headers))).toMatchObject({ amountIrr: '2000000' })
    // While the bank may still answer, another method is refused; the same one continues the same attempt.
    const switched = await pay(c.headers, o.id, 'gateway')
    expect(switched.json().details).toEqual({ reason: 'PAYMENT_IN_PROGRESS', orderId: o.id })
    expect((await ok(pay(c.headers, o.id, 'mixed'), 201)).paymentId).toBe(first.paymentId)
    await bank(c.headers, first.redirectUrl, 'failed')
    expect((await getOrder(c.headers, o.id)).status).toBe('PAYMENT_FAILED')
    expect(await balance(c.user.id)).toBe('1000000')

    await fund(c.user.id, 5_000_000n) // more money must not turn a plain retry into a bigger wallet share
    const second = await ok(pay(c.headers, o.id), 201)
    const authority = authorityOf(second.redirectUrl)
    expect(psp.peek(authority)!.amountIrr).toBe(2_000_000n)
    await bank(c.headers, second.redirectUrl, 'success')
    await Promise.all([1, 2, 3].map((i) => signed({ eventId: `evt-dup-mixed-${i}`, authority, status: 'OK' })))
    expect(await debits(c.user.id)).toMatchObject([{ amountIrr: -1_000_000n, paymentId: second.paymentId }])
    expect(await balance(c.user.id)).toBe('5000000')
    expect(await getOrder(c.headers, o.id)).toMatchObject({ status: 'FULFILLMENT_PENDING', payments: [{ status: 'failed', walletIrr: '1000000' }, { status: 'paid', amountIrr: '2000000', walletIrr: '1000000' }] })
  })

  it('mixed paid too late, or with the wallet emptied meanwhile: only the bank part comes back, the share is never taken', async () => {
    const w = await world()
    const p = await w.pkg({ priceIrr: '3000000' })
    const c = await loginAs(['customer'])
    const o = await order(c.headers, [{ packageId: p.id, fields: PLAYER }])
    await fund(c.user.id, 1_000_000n)
    const late = await ok(pay(c.headers, o.id, 'mixed'), 201)
    psp.complete(authorityOf(late.redirectUrl), 'unknown') // paid at the bank, callback lost
    await sweepOrders(testDb, app.sms, new Date(Date.now() + 60 * 60_000))
    expect((await getOrder(c.headers, o.id)).status).toBe('QUOTE_EXPIRED')
    await reconcilePayments(testDb, psp, new Date(Date.now() + 61 * 60_000))
    expect(await testDb.select().from(refunds).where(eq(refunds.orderId, o.id))).toMatchObject([{ amountIrr: 2_000_000n, reason: 'late_or_duplicate_payment' }])
    expect(await balance(c.user.id)).toBe('1000000')

    // The expired order left its row in the cart, so this one has two rows.
    const o2 = await order(c.headers, [{ packageId: p.id, fields: PLAYER }])
    expect(o2.totalIrr).toBe('6000000')
    const second = await ok(pay(c.headers, o2.id, 'mixed'), 201)
    await fund(c.user.id, -600_000n)
    await bank(c.headers, second.redirectUrl, 'success')
    expect((await getOrder(c.headers, o2.id)).status).toBe('PAYMENT_PENDING')
    expect(await testDb.select().from(refunds).where(eq(refunds.orderId, o2.id))).toMatchObject([{ amountIrr: 5_000_000n }])
    expect(await balance(c.user.id)).toBe('400000')
  })

  it('mixed with an empty wallet is a gateway payment; with enough money it is a wallet payment', async () => {
    const w = await world()
    const p = await w.pkg({ priceIrr: '1000000' })
    const c = await loginAs(['customer'])
    const o = await order(c.headers, [{ packageId: p.id, fields: PLAYER }])
    const r = await ok(pay(c.headers, o.id, 'mixed'), 201)
    expect(psp.peek(authorityOf(r.redirectUrl))!.amountIrr).toBe(1_000_000n)
    await bank(c.headers, r.redirectUrl, 'cancel')
    await fund(c.user.id, 1_000_000n)
    expect((await ok(pay(c.headers, o.id, 'mixed'), 201)).redirectUrl).toMatch(/^\/payment\/result/)
    expect(await balance(c.user.id)).toBe('0')
  })
})

describe('wallet top-up', () => {
  const topup = (h: H, amountIrr: string) => call('POST', '/api/account/wallet/topups', h, { amountIrr })
  const state = (h: H, id: string) => ok(call('GET', `/api/account/wallet/topups/${id}`, h))
  const bank = (h: H, redirect: string, outcome: string) => ok(call('POST', `/api/payments/mock/${authorityOf(redirect)}/complete`, h, { outcome }))

  it('credits the wallet once, only after a verified payment; the minimum is an admin setting', async () => {
    const c = await loginAs(['customer'])
    expect((await topup(c.headers, '499990')).statusCode).toBe(422)
    expect((await topup(c.headers, '500005')).statusCode).toBe(422) // not a whole toman
    const t = await ok(topup(c.headers, '2000000'), 201)
    expect(await state(c.headers, t.paymentId)).toMatchObject({ payment: { status: 'created', amountIrr: '2000000' }, balanceIrr: '0' })
    expect((await call('GET', `/api/account/wallet/topups/${t.paymentId}`, (await loginAs(['customer'])).headers)).statusCode).toBe(404)
    expect((await call('GET', `/api/payments/${t.paymentId}`, c.headers)).statusCode).toBe(404)
    expect((await bank(c.headers, t.redirectUrl, 'success')).redirect).toBe(`/account/wallet/result?payment=${t.paymentId}`)
    await Promise.all([1, 2].map((i) => signed({ eventId: `evt-topup-dup-${i}`, authority: authorityOf(t.redirectUrl), status: 'OK' })))
    expect(await state(c.headers, t.paymentId)).toMatchObject({ payment: { status: 'paid' }, balanceIrr: '2000000' })
    expect(await ok(call('GET', '/api/account/wallet', c.headers))).toMatchObject({ balanceIrr: '2000000', topup: { minIrr: '500000', maxIrr: null }, transactions: [{ kind: 'topup', kindFa: 'شارژ کیف پول', amountIrr: '2000000' }] })

    const boss = await loginAs(['super_admin'])
    const fin = await loginAs(['finance_admin'])
    expect((await call('PUT', '/api/admin/settings/wallet', fin.headers, { topupMinIrr: '1000000', topupMaxIrr: null })).statusCode).toBe(403)
    expect((await call('PUT', '/api/admin/settings/wallet', boss.headers, { topupMinIrr: '1000000', topupMaxIrr: '500000' })).statusCode).toBe(422)
    await ok(call('PUT', '/api/admin/settings/wallet', boss.headers, { topupMinIrr: '1000000', topupMaxIrr: '3000000' }))
    expect((await topup(c.headers, '900000')).statusCode).toBe(422)
    expect((await topup(c.headers, '3000010')).statusCode).toBe(422)
  })

  it('failed, pending, lost and wrong-amount answers: nothing is credited without proof, a lost callback is reconciled', async () => {
    const c = await loginAs(['customer'])
    const failed = await ok(topup(c.headers, '1000000'), 201)
    await bank(c.headers, failed.redirectUrl, 'failed')
    expect(await state(c.headers, failed.paymentId)).toMatchObject({ payment: { status: 'failed' }, balanceIrr: '0' })
    const wrong = await ok(topup(c.headers, '1000000'), 201)
    await bank(c.headers, wrong.redirectUrl, 'wrong_amount')
    expect(await state(c.headers, wrong.paymentId)).toMatchObject({ payment: { status: 'failed' }, balanceIrr: '0' })
    expect((await testDb.select().from(opsAlerts)).map((a) => a.dedupeKey)).toEqual([`topup_mismatch:${wrong.paymentId}`])
    const pending = await ok(topup(c.headers, '1000000'), 201)
    await bank(c.headers, pending.redirectUrl, 'pending')
    expect((await state(c.headers, pending.paymentId)).payment.status).toBe('pending')
    expect(await ok(call('POST', `/api/account/wallet/topups/${pending.paymentId}/recheck`, c.headers))).toMatchObject({ payment: { status: 'paid' }, balanceIrr: '1000000' })
    const lost = await ok(topup(c.headers, '1000000'), 201)
    await bank(c.headers, lost.redirectUrl, 'unknown')
    await reconcilePayments(testDb, psp, new Date(Date.now() + 2 * 60_000))
    expect(await state(c.headers, lost.paymentId)).toMatchObject({ payment: { status: 'paid' }, balanceIrr: '2000000' })
  })

  it("a top-up with someone else's card, or charged back, holds later wallet orders until a reviewer releases them", async () => {
    const w = await world()
    const p = await w.pkg({ type: 'code', priceIrr: '1000000' })
    const c = await loginAs(['customer'])
    const t = await ok(topup(c.headers, '2000000'), 201)
    await bank(c.headers, t.redirectUrl, 'payer_mismatch')
    const o = await order(c.headers, [{ packageId: p.id }])
    await ok(call('POST', '/api/payments/start', c.headers, { orderId: o.id, method: 'wallet' }), 201)
    expect(await getOrder(c.headers, o.id)).toMatchObject({ status: 'FULFILLMENT_PENDING', held: true, lines: [{ status: 'queued' }] })
    const risk = await loginAs(['risk_reviewer'])
    await ok(call('POST', `/api/admin/orders/${o.number}/release`, risk.headers, { note: 'بررسی شد' }))
    expect((await getOrder(c.headers, o.id)).status).toBe('DELIVERED')

    expect((await ok(signed({ eventId: 'evt-topup-chargeback', authority: authorityOf(t.redirectUrl), kind: 'chargeback' }))).disputed).toBe(true)
    expect((await testDb.select().from(riskFlags).where(eq(riskFlags.userId, c.user.id))).map((f) => f.kind).sort()).toEqual(['chargeback', 'payer_mismatch'])
    expect((await testDb.select().from(opsAlerts)).map((a) => a.dedupeKey)).toContain(`topup_chargeback:${t.paymentId}`)
  })
})

describe('bank dispute: the bank pays back, the wallet does not', () => {
  it('no refund request or approval while disputed, an older request can be rejected, refunds work after the release', async () => {
    const w = await world()
    const p = await w.pkg({ priceIrr: '1000000' })
    const c = await loginAs(['customer'])
    const o = await order(c.headers, [{ packageId: p.id, fields: PLAYER }, { packageId: p.id, fields: PLAYER }])
    const s = await start(c.headers, o.id)
    await ok(call('POST', `/api/payments/mock/${authorityOf(s.redirectUrl)}/complete`, c.headers, { outcome: 'success' }))
    const [fin, fin2] = [await loginAs(['finance_admin']), await loginAs(['finance_admin'])]
    const ask = (row: number) => call('POST', `/api/admin/orders/${o.number}/rows/${row}/refund`, fin.headers, { reason: 'مشتری منصرف شد' })
    const before = (await ok(ask(1), 201)).refund
    await ok(signed({ eventId: 'evt-dispute-refund', authority: authorityOf(s.redirectUrl), kind: 'chargeback' }))
    expect((await ask(2)).json().errorCode).toBe('ORDER_DISPUTED')
    expect((await call('POST', `/api/admin/refunds/${before.id}/approve`, fin2.headers, {})).json().errorCode).toBe('ORDER_DISPUTED')
    expect((await ok(call('GET', '/api/account/wallet', c.headers))).balanceIrr).toBe('0')
    await ok(call('POST', `/api/admin/refunds/${before.id}/reject`, fin2.headers, { reason: 'بانک برمی‌گرداند' }))
    expect((await getOrder(c.headers, o.id)).status).toBe('DISPUTED')
    await ok(call('POST', `/api/admin/orders/${o.number}/release`, fin.headers, { note: 'اعتراض رد شد' }))
    const again = (await ok(ask(1), 201)).refund
    await ok(call('POST', `/api/admin/refunds/${again.id}/approve`, fin2.headers, {}))
    expect((await ok(call('GET', '/api/account/wallet', c.headers))).balanceIrr).toBe('1000000')
  })
})

describe('mock-sale seed (E2E fixture)', () => {
  it('stocks a sellable fictional game under a simulated approval, and is refused in production and staging', async () => {
    expect(await seedMockSale(testDb, testConfig())).toBe(2)
    expect(await seedMockSale(testDb, testConfig())).toBe(2) // idempotent game, more stock
    const g = (await ok(call('GET', '/api/games/mock-arcade-test'))).game
    expect(g.packages.map((p: { purchasable: boolean }) => p.purchasable)).toEqual([true, true])
    await expect(seedMockSale(testDb, { ...testConfig(), NODE_ENV: 'staging' })).rejects.toThrow(/refused/)
    await expect(seedMockSale(testDb, { ...testConfig(), NODE_ENV: 'production' })).rejects.toThrow(/refused/)
  })
})
