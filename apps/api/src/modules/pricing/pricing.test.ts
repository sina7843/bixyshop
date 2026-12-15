// BIXY-03 integration tests (real PostgreSQL): rate versions, repricing scope, actual-cost pricing, formula
// controls, second approvals, schedule, rollback, quotes, permissions, immutability and audit.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type { FastifyInstance } from 'fastify'
import { eq, sql } from 'drizzle-orm'
import { auditEvents, categories, fxRateVersions, packages, priceQuotes, skuPrices } from '../../db/schema'
import { loginAs, makeApp, testConfig, testDb } from '../../../test/helpers'
import { loadValidQuote } from './quotes'
import { runPricingSchedule } from './service'

let app: FastifyInstance
beforeAll(async () => {
  app = await makeApp()
})
afterAll(async () => {
  await app.close()
})
beforeEach(async () => {
  await testDb.insert(categories).values([{ slug: 'mobile-games', titleFa: 'بازی موبایل', sort: 1 }])
})

type H = Record<string, string>
const call = (method: 'GET' | 'POST' | 'PATCH' | 'PUT', url: string, headers: H = {}, payload?: unknown) =>
  app.inject({ method, url, headers, ...(payload !== undefined ? { payload: payload as object } : {}) })
const future = (days = 90) => new Date(Date.now() + days * 86_400_000).toISOString()

let seq = 0
/** Staff, one published game and a supplier; `pkg()` adds a sellable (approved, listed, stocked) package. */
async function world() {
  const cm = await loginAs(['catalog_manager'])
  const boss = await loginAs(['super_admin'])
  const pm = await loginAs(['pricing_manager'])
  const pm2 = await loginAs(['pricing_manager'])
  const g = (await call('POST', '/api/admin/products', cm.headers, { nameFa: 'بازی', nameEn: `Price Arena ${++seq}`, unitName: 'سکه', categories: ['mobile-games'], platforms: ['mobile'], regions: ['global'], status: 'published' })).json().game
  await call('POST', `/api/admin/products/${g.id}/fields`, cm.headers, { key: 'player_id', label: 'آی‌دی', type: 'number', required: true })
  const s = (await call('POST', '/api/admin/suppliers', cm.headers, { name: `تأمین ${seq}`, kind: 'distributor', provenance: 'قرارداد آزمایشی' })).json().supplier
  const dollar = async (name: string, rateIrr: string, over: object = {}) => {
    const r = await call('POST', '/api/admin/rates/dollars', pm.headers, { name, method: 'manual', rateIrr, ...over })
    expect(r.statusCode).toBe(201)
    return r.json().series as { id: string; current: { id: string; rateIrr: string } }
  }
  const pkg = async (body: object, batch: object | null = { currency: 'USD', amountPaid: '80.00', unitsReceived: 100 }) => {
    const p = (await call('POST', `/api/admin/products/${g.id}/packages`, cm.headers, { label: `P${++seq}`, platform: 'mobile', region: 'global', fulfillmentType: 'player_topup', etaMinutes: 30, ...body })).json().package
    const rv = (await call('POST', `/api/admin/packages/${p.id}/reviews`, cm.headers, { supplierId: s.id, publisherTermsRef: 'T', evidenceRef: 'E', supplyPath: 'S', fulfillmentType: 'player_topup', regions: ['global'], platforms: ['mobile'], pspCategoryAccepted: true, reviewDueAt: future() })).json().review
    expect((await call('POST', `/api/admin/reviews/${rv.id}/decision`, boss.headers, { decision: 'approved' })).statusCode).toBe(200)
    if (batch) expect((await call('POST', '/api/admin/inventory/batches', cm.headers, { packageId: p.id, supplierId: s.id, fees: '0', invoiceRef: 'INV', region: 'global', purchasedAt: new Date().toISOString(), ...batch })).statusCode).toBe(201)
    expect((await call('PATCH', `/api/admin/packages/${p.id}`, cm.headers, { listed: true })).statusCode).toBe(200)
    return p as { id: string }
  }
  const price = async (id: string) => (await testDb.select({ v: packages.priceIrr }).from(packages).where(eq(packages.id, id)))[0]!.v?.toString() ?? null
  const rule = (id: string, body: object, h = pm.headers) => call('PUT', `/api/admin/pricing/packages/${id}/rule`, h, { reason: 'test', ...body })
  return { cm, boss, pm, pm2, g, s, dollar, pkg, price, rule }
}

describe('rates reprice FX-sensitive packages only', () => {
  it('previews and publishes: FX_BASED and USD-cost BULK change; FIXED_IRR and IRR-cost BULK do not', async () => {
    const w = await world()
    const d = await w.dollar('دلار عمومی', '900000')
    const fx = await w.pkg({ priceMode: 'usd', usdCents: '499', dollarName: 'دلار عمومی', profitPercentBp: 800, profitFixedIrr: '50000' })
    const fixed = await w.pkg({ priceMode: 'fixed', priceIrr: '4446090' })
    const bulkUsd = await w.pkg({})
    expect((await w.rule(bulkUsd.id, { mode: 'BULK_COST', fxSeriesId: d.id, params: { targetMarginBp: 2000 } })).statusCode).toBe(201)
    const bulkIrr = await w.pkg({}, { currency: 'IRR', amountPaid: '72000000', unitsReceived: 100 })
    expect((await w.rule(bulkIrr.id, { mode: 'BULK_COST', fxSeriesId: d.id, params: { targetMarginBp: 2000 } })).statusCode).toBe(201)
    // V-01 example: 4.99 × 90,000 toman × 1.08 + 5,000 toman = 490,028 toman.
    expect(await w.price(fx.id)).toBe('4900280')
    expect(await w.price(bulkUsd.id)).toBe('900000') // $80 actually paid / 100 units × 900,000 / (1 − 20%)
    expect(await w.price(bulkIrr.id)).toBe('900000') // 720,000 IRR / 0.8, no FX term
    expect(await w.price(fixed.id)).toBe('4446090')

    const pv = (await call('POST', '/api/admin/exchange-rates/preview', w.pm.headers, { seriesId: d.id, rateIrr: '990000' })).json().preview
    expect(pv).toMatchObject({ currentRateIrr: '900000.0000', proposedRateIrr: '990000', changeBp: 1000, requiresApproval: true })
    const ids = pv.rows.map((r: { packageId: string }) => r.packageId).sort()
    expect(ids).toEqual([fx.id, bulkUsd.id].sort())
    expect(pv.rows.find((r: { packageId: string }) => r.packageId === fx.id)).toMatchObject({ oldIrr: '4900280', newIrr: '5385310', large: false })

    // +10% needs a second person; the proposer can't approve it.
    const pub = await call('POST', '/api/admin/exchange-rates/publish', w.pm.headers, { seriesId: d.id, rateIrr: '990000', reason: 'نرخ بازار' })
    expect(pub.statusCode).toBe(201)
    const v = pub.json().version
    expect(v).toMatchObject({ status: 'pending_approval', version: 2 })
    expect(await w.price(fx.id)).toBe('4900280')
    expect((await call('POST', `/api/admin/exchange-rates/versions/${v.id}/decision`, w.pm.headers, { decision: 'approved' })).statusCode).toBe(403)
    const ok = await call('POST', `/api/admin/exchange-rates/versions/${v.id}/decision`, w.pm2.headers, { decision: 'approved' })
    expect(ok.statusCode).toBe(200)
    expect(ok.json()).toMatchObject({ version: { status: 'published' }, publication: { status: 'done', changed: 2, blocked: 0 } })
    expect(await w.price(fx.id)).toBe('5385310')
    expect(await w.price(bulkUsd.id)).toBe('990000')
    expect(await w.price(bulkIrr.id)).toBe('900000')
    expect(await w.price(fixed.id)).toBe('4446090')
    expect((await call('POST', `/api/admin/exchange-rates/versions/${v.id}/decision`, w.pm2.headers, { decision: 'approved' })).statusCode).toBe(409)

    // History and audit: every price has an immutable row naming its rate version.
    const hist = (await call('GET', `/api/admin/pricing/packages/${fx.id}`, w.pm.headers)).json()
    expect(hist.history.map((h: { priceIrr: string }) => h.priceIrr)).toEqual(['5385310', '4900280'])
    expect(hist.history[0]).toMatchObject({ kind: 'rate', fxRateVersionId: v.id, previousIrr: '4900280' })
    const actions = (await testDb.select({ a: auditEvents.action }).from(auditEvents)).map((x) => x.a)
    expect(actions).toEqual(expect.arrayContaining(['pricing.series.create', 'pricing.rate.propose', 'pricing.rate.approved', 'pricing.rate.publish', 'pricing.reprice', 'pricing.rule.create']))
    const log = (await call('GET', '/api/admin/rates', w.pm.headers)).json()
    expect(log.series[0]).toMatchObject({ name: 'دلار عمومی', linkedPackages: 2, stale: false, current: { version: 2 } })
    expect(log.log[0]).toMatchObject({ version: 2, publication: { changed: 2 } })
  })

  it('small changes publish at once, schedules wait for their time, rollback is a new version', async () => {
    const w = await world()
    const d = await w.dollar('دلار پابجی', '810000')
    const fx = await w.pkg({ priceMode: 'usd', usdCents: '100', dollarName: 'دلار پابجی' })
    expect(await w.price(fx.id)).toBe('810000')
    const now = await call('POST', '/api/admin/exchange-rates/publish', w.pm.headers, { seriesId: d.id, rateIrr: '820000', reason: 'روزانه' })
    expect(now.json()).toMatchObject({ version: { status: 'published', version: 2 }, publication: { changed: 1 } })
    // Rollback to version 1 = version 3 with version 1's value; old versions stay untouched.
    const v1 = (await testDb.select().from(fxRateVersions).where(eq(fxRateVersions.version, 1)))[0]!
    const rb = (await call('POST', '/api/admin/exchange-rates/publish', w.pm.headers, { seriesId: d.id, rateIrr: '810000', reason: 'بازگشت', rollbackOf: v1.id })).json()
    expect(rb.version).toMatchObject({ version: 3, rollbackOf: v1.id, status: 'published' })
    expect(await w.price(fx.id)).toBe('810000')
    const at = new Date(Date.now() + 3_600_000)
    const later = (await call('POST', '/api/admin/exchange-rates/publish', w.pm.headers, { seriesId: d.id, rateIrr: '830000', reason: 'فردا', effectiveAt: at.toISOString() })).json()
    expect(later.version.status).toBe('scheduled')
    expect(await runPricingSchedule(testDb)).toMatchObject({ rates: 0 })
    expect(await w.price(fx.id)).toBe('810000')
    expect(await runPricingSchedule(testDb, new Date(at.getTime() + 1000))).toMatchObject({ rates: 1 })
    expect(await w.price(fx.id)).toBe('830000')
    expect((await testDb.select().from(fxRateVersions)).length).toBe(4)
  })

  it('stale rate: a dollar with «توقف فروش» pauses its packages; manual and fixed ones keep selling', async () => {
    const w = await world()
    const d = await w.dollar('دلار تند', '900000', { staleAfterHours: 1, pauseWhenStale: true })
    const fx = await w.pkg({ priceMode: 'usd', usdCents: '100', dollarName: 'دلار تند' })
    const fixed = await w.pkg({ priceMode: 'fixed', priceIrr: '100000' })
    await testDb.update(fxRateVersions).set({ publishedAt: new Date(Date.now() - 2 * 3_600_000) }).where(eq(fxRateVersions.seriesId, d.id))
    const game = (await call('GET', `/api/games/${w.g.slug}`)).json().game
    const byId = (id: string) => game.packages.find((p: { id: string }) => p.id === id)
    expect(byId(fx.id)).toMatchObject({ purchasable: false, reasons: ['PRICE_PAUSED'] })
    expect(byId(fixed.id)).toMatchObject({ purchasable: true })
    expect((await call('GET', '/api/admin/rates', w.pm.headers)).json().series[0]).toMatchObject({ stale: true, paused: true })
  })
})

describe('rules: formula controls, approvals, overrides', () => {
  it('invalid formulas never publish; negative margins need a second person; game defaults apply under overrides', async () => {
    const w = await world()
    const d = await w.dollar('دلار عمومی', '900000')
    const p = await w.pkg({ priceMode: 'usd', usdCents: '100', dollarName: 'دلار عمومی', profitFixedIrr: '50000' })
    expect(await w.price(p.id)).toBe('950000')
    expect((await w.rule(p.id, { mode: 'BULK_COST', fxSeriesId: d.id, params: { targetMarginBp: 6000, paymentFeeBp: 4000 } })).json()).toMatchObject({ errorCode: 'PRICING_INVALID' })
    expect((await w.rule(p.id, { mode: 'FX_BASED', params: { markupBp: 1000 } })).json()).toMatchObject({ errorCode: 'PRICING_INVALID', details: { error: 'CURRENCY_MISMATCH' } })
    expect((await w.rule(p.id, { mode: 'CUSTOM_FORMULA', params: { template: 'eval', code: '1+1' } })).statusCode).toBe(422)
    expect((await w.rule(p.id, { mode: 'FIXED_IRR', params: { priceIrr: '500005' } })).statusCode).toBe(422) // not a whole toman
    expect((await w.rule(p.id, { mode: 'BULK_COST', fxSeriesId: d.id, params: { targetMarginBp: 2000, maxPriceIrr: '100000' } })).json().errorCode).toBe('PRICING_INVALID')
    const neg = await w.rule(p.id, { mode: 'BULK_COST', fxSeriesId: d.id, params: { targetMarginBp: 0, paymentFeeBp: 0, floorMarginBp: 500 } })
    expect(neg.statusCode).toBe(409)
    expect(neg.json().errorCode).toBe('MARGIN_FLOOR')
    expect(await w.price(p.id)).toBe('950000') // the old price stays

    // The min-profit template can't go below cost; a plain −10% markup can.
    expect((await w.rule(p.id, { mode: 'CUSTOM_FORMULA', fxSeriesId: d.id, params: { template: 'fx_markup_min_profit', markupBp: -1000 } })).json().checks[0].evaluation).toMatchObject({ priceIrr: '900000', marginBp: 0 })
    const pend = await w.rule(p.id, { mode: 'FX_BASED', fxSeriesId: d.id, params: { markupBp: -1000 }, allowBelowFloor: true })
    expect(pend.statusCode).toBe(201)
    const r = pend.json().rule
    expect(r.status).toBe('pending_approval')
    expect(await w.price(p.id)).toBe('900000') // the template rule above is live; the pending one is not
    // `rates` alone can't authorise; the boss can (not the creator).
    expect((await call('POST', `/api/admin/pricing/rules/${r.id}/decision`, w.pm2.headers, { decision: 'approved' })).statusCode).toBe(403)
    const ok = await call('POST', `/api/admin/pricing/rules/${r.id}/decision`, w.boss.headers, { decision: 'approved' })
    expect(ok.statusCode).toBe(200)
    expect(ok.json().rule).toMatchObject({ status: 'active', approvedBy: w.boss.user.id })
    // Authorised: $1 × 900,000 × 0.9 = 810,000 IRR, a logged negative margin.
    expect(await w.price(p.id)).toBe('810000')

    // Game default for packages without their own rule.
    const plain = (await call('POST', `/api/admin/products/${w.g.id}/packages`, w.cm.headers, { label: 'G', platform: 'mobile', region: 'global', fulfillmentType: 'player_topup', etaMinutes: 5, priceMode: 'usd', usdCents: '200' })).json().package
    const gd = await call('PUT', `/api/admin/pricing/games/${w.g.id}/rule`, w.pm.headers, { mode: 'FX_BASED', fxSeriesId: d.id, params: { markupBp: 1000 }, reason: 'پیش‌فرض بازی' })
    expect(gd.statusCode).toBe(201)
    expect(await w.price(plain.id)).toBe('1980000')
    expect(await w.price(p.id)).toBe('810000') // has its own override
  })

  it('a temporary manual override lapses back to the previous rule', async () => {
    const w = await world()
    await w.dollar('دلار عمومی', '900000')
    const p = await w.pkg({ priceMode: 'usd', usdCents: '100', dollarName: 'دلار عمومی' })
    const until = new Date(Date.now() + 3_600_000)
    expect((await w.rule(p.id, { mode: 'FIXED_IRR', params: { priceIrr: '700000' }, expiresAt: until.toISOString() })).statusCode).toBe(201)
    expect(await w.price(p.id)).toBe('700000')
    expect(await runPricingSchedule(testDb, new Date(until.getTime() + 1000))).toMatchObject({ overrides: 1 })
    expect(await w.price(p.id)).toBe('900000')
  })

  it('simulation previews without writing; unknown dollar in the package form is refused', async () => {
    const w = await world()
    const d = await w.dollar('دلار عمومی', '900000')
    const sim = await call('POST', '/api/admin/pricing/simulate', w.cm.headers, { usdCents: '499', mode: 'FX_BASED', fxSeriesId: d.id, params: { markupBp: 800, fixedFeeIrr: '50000' } })
    expect(sim.statusCode).toBe(200)
    expect(sim.json().evaluation).toMatchObject({ priceIrr: '4900280', marginBp: 835 })
    const what = await call('POST', '/api/admin/pricing/simulate', w.pm.headers, { usdCents: '100', mode: 'FX_BASED', fxSeriesId: d.id, params: {}, rateIrr: '1000000' })
    expect(what.json().evaluation.priceIrr).toBe('1000000')
    expect((await call('POST', `/api/admin/products/${w.g.id}/packages`, w.cm.headers, { label: 'X', platform: 'mobile', region: 'global', fulfillmentType: 'player_topup', etaMinutes: 5, priceMode: 'usd', usdCents: '100', dollarName: 'دلار ناشناس' })).statusCode).toBe(422)
  })
})

describe('quotes', () => {
  it('stable during its lifetime, unusable after expiry, requote needs confirmation, tampering is detected', async () => {
    const w = await world()
    const d = await w.dollar('دلار عمومی', '900000')
    const fx = await w.pkg({ priceMode: 'usd', usdCents: '100', dollarName: 'دلار عمومی' })
    const fixed = await w.pkg({ priceMode: 'fixed', priceIrr: '100000' })
    const c = await loginAs(['customer'])
    expect((await call('POST', '/api/checkout/quote', {}, { lines: [{ packageId: fx.id, quantity: 1 }] })).statusCode).toBe(401)
    const r = await call('POST', '/api/checkout/quote', c.headers, { lines: [{ packageId: fx.id, quantity: 2 }, { packageId: fixed.id, quantity: 1 }] })
    expect(r.statusCode).toBe(201)
    const q = r.json().quote
    expect(q).toMatchObject({ currency: 'IRR', subtotalIrr: '1900000', feesIrr: '0', taxIrr: '0', totalIrr: '1900000', expired: false, requiresConfirmation: false })
    expect(new Date(q.expiresAt).getTime() - new Date(q.createdAt).getTime()).toBe(900_000)
    expect(q.lines[0]).toMatchObject({ unitPriceIrr: '900000', lineTotalIrr: '1800000', fxRateVersionId: d.current.id })

    // A rate change re-prices the store, not the quote.
    expect((await call('POST', '/api/admin/exchange-rates/publish', w.pm.headers, { seriesId: d.id, rateIrr: '950000', reason: 'بازار' })).statusCode).toBe(201)
    expect(await w.price(fx.id)).toBe('950000')
    expect((await call('GET', `/api/checkout/quote/${q.id}`, c.headers)).json().quote.totalIrr).toBe('1900000')
    expect((await call('POST', `/api/checkout/quote/${q.id}/validate`, c.headers)).statusCode).toBe(200)
    await expect(loadValidQuote(testDb, testConfig(), q.id, c.user.id, new Date(Date.now() + 901_000))).rejects.toMatchObject({ errorCode: 'QUOTE_EXPIRED' })
    // Somebody else's quote does not exist for them.
    const other = await loginAs(['customer'])
    expect((await call('GET', `/api/checkout/quote/${q.id}`, other.headers)).statusCode).toBe(404)

    const rq = (await call('POST', `/api/checkout/quote/${q.id}/requote`, c.headers)).json()
    expect(rq).toMatchObject({ changed: true, quote: { totalIrr: '2000000', previousQuoteId: q.id, requiresConfirmation: true } })
    expect((await call('POST', `/api/checkout/quote/${rq.quote.id}/validate`, c.headers)).json().errorCode).toBe('QUOTE_CONFIRMATION_REQUIRED')
    expect((await call('POST', `/api/checkout/quote/${rq.quote.id}/confirm`, c.headers)).statusCode).toBe(200)
    expect((await call('POST', `/api/checkout/quote/${rq.quote.id}/validate`, c.headers)).statusCode).toBe(200)

    // The row is immutable; forcing a change past the trigger breaks the signature.
    await expect(testDb.update(priceQuotes).set({ totalIrr: 1n }).where(eq(priceQuotes.id, q.id))).rejects.toThrow()
    await testDb.transaction(async (tx) => {
      await tx.execute(sql`set local session_replication_role = replica`)
      await tx.update(priceQuotes).set({ totalIrr: 1n }).where(eq(priceQuotes.id, q.id))
    })
    expect((await call('GET', `/api/checkout/quote/${q.id}`, c.headers)).json().errorCode).toBe('QUOTE_INVALID')
  })

  it('refuses packages that are not purchasable or short of stock', async () => {
    const w = await world()
    const p = await w.pkg({ priceMode: 'fixed', priceIrr: '100000' })
    const noStock = await w.pkg({ priceMode: 'fixed', priceIrr: '100000' }, null)
    const c = await loginAs(['customer'])
    const short = await call('POST', '/api/checkout/quote', c.headers, { lines: [{ packageId: p.id, quantity: 10 }] })
    expect(short.statusCode).toBe(201) // 100 units in stock: 10 is fine
    const none = await call('POST', '/api/checkout/quote', c.headers, { lines: [{ packageId: noStock.id, quantity: 1 }] })
    expect(none.statusCode).toBe(409)
    expect(none.json()).toMatchObject({ errorCode: 'NOT_PURCHASABLE', details: { packages: [{ packageId: noStock.id, reasons: ['OUT_OF_STOCK'] }] } })
    await call('PATCH', `/api/admin/packages/${p.id}`, w.cm.headers, { available: false })
    expect((await call('POST', '/api/checkout/quote', c.headers, { lines: [{ packageId: p.id, quantity: 1 }] })).json().details.packages[0].reasons).toEqual(['SALE_OFF'])
    expect((await call('POST', '/api/checkout/quote', c.headers, { lines: [{ packageId: p.id, quantity: 1 }, { packageId: p.id, quantity: 1 }] })).statusCode).toBe(422)
  })
})

describe('permissions and immutability', () => {
  it('only `rates` changes rates and rules; `edit` reads and simulates; customers and support get nothing', async () => {
    const w = await world()
    const d = await w.dollar('دلار عمومی', '900000')
    const cust = await loginAs(['customer'])
    const support = await loginAs(['support_agent'])
    const noMfa = await loginAs(['pricing_manager'], { mfa: false })
    const pub = { seriesId: d.id, rateIrr: '910000', reason: 'x' }
    for (const h of [w.cm.headers, cust.headers, support.headers]) {
      expect((await call('POST', '/api/admin/exchange-rates/publish', h, pub)).statusCode).toBe(403)
      expect((await call('POST', '/api/admin/rates/dollars', h, { name: 'x', method: 'manual', rateIrr: '1' })).statusCode).toBe(403)
    }
    expect((await call('POST', '/api/admin/exchange-rates/publish', noMfa.headers, pub)).statusCode).toBe(403)
    expect((await call('GET', '/api/admin/rates', w.cm.headers)).statusCode).toBe(200)
    expect((await call('GET', '/api/admin/rates', support.headers)).statusCode).toBe(403)
    expect((await call('GET', '/api/admin/rates')).statusCode).toBe(401)
    expect((await call('PUT', `/api/admin/pricing/games/${w.g.id}/rule`, w.cm.headers, { mode: 'FIXED_IRR', params: { priceIrr: '10' }, reason: 'x' })).statusCode).toBe(403)
    // Live rate feeds are not configured in this mock stage.
    expect((await call('POST', '/api/admin/rates/dollars', w.pm.headers, { name: 'زنده', method: 'service' })).json().details.reason).toBe('RATE_SERVICE_NOT_CONFIGURED')
    expect((await call('POST', '/api/admin/rates/dollars', w.pm.headers, { name: 'دلار عمومی', method: 'manual', rateIrr: '1' })).json().details.reason).toBe('NAME_TAKEN')
    expect((await call('POST', '/api/admin/rates/dollars', w.pm.headers, { name: 'صفر', method: 'manual', rateIrr: '0' })).statusCode).toBe(422)
  })

  it('rate versions, rules and price history refuse updates and deletes', async () => {
    const w = await world()
    await w.dollar('دلار عمومی', '900000')
    const p = await w.pkg({ priceMode: 'usd', usdCents: '100', dollarName: 'دلار عمومی' })
    await expect(testDb.update(fxRateVersions).set({ rateIrr: '1' })).rejects.toThrow()
    await expect(testDb.delete(fxRateVersions)).rejects.toThrow()
    await expect(testDb.update(skuPrices).set({ priceIrr: 1n }).where(eq(skuPrices.packageId, p.id))).rejects.toThrow()
    await expect(testDb.execute(sql`update pricing_rules set params = '{}'::jsonb`)).rejects.toThrow()
  })
})
