// BIXY-04 integration tests (real PostgreSQL): policy versions and RBAC, the checkout gate on real quotes
// (total, single item, always-check, AND/OR, highest level, rolling spend incl. parallel split orders), the mock
// provider outcomes (match, mismatch, unavailable, manual, timeout, pending + signed callback), reviewer flows
// (approve, changes, reject, appeal), exceptions vs mandatory rules, staff bypass attempts and PII leaks.
// Amounts are arbitrary test values, not Iranian legal thresholds.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type { FastifyInstance } from 'fastify'
import { and, eq, sql } from 'drizzle-orm'
import { DEFAULT_LEVELS, DEFAULT_LIMITS, KYC_CONSENT, type KycRuleSpec } from '@bixyshop/shared'
import { buildApp } from '../../app'
import { auditEvents, smsOutbox, categories, kycEvaluations, kycExposures, kycIdentityVault, kycProfiles, kycRequests, riskFlags } from '../../db/schema'
import { loginAs, testConfig, testDb } from '../../../test/helpers'
import { loadValidQuote } from '../pricing/quotes'
import { callbackSignature } from './index'
import { MockVerificationProvider, type VerificationProvider } from './provider'
import { evaluateCheckout, voidExposure } from './service'

let app: FastifyInstance
const logs: string[] = []
beforeAll(async () => {
  app = await buildApp(testConfig(), { db: testDb, logStream: { write: (l) => void logs.push(l) } })
})
afterAll(async () => {
  await app.close()
})
beforeEach(async () => {
  await testDb.insert(categories).values([{ slug: 'mobile-games', titleFa: 'بازی موبایل', sort: 1 }])
})

type H = Record<string, string>
const call = (method: 'GET' | 'POST' | 'PATCH', url: string, headers: H = {}, payload?: unknown, a = app) =>
  a.inject({ method, url, headers, ...(payload !== undefined ? { payload: payload as object } : {}) })
const future = (days = 90) => new Date(Date.now() + days * 86_400_000).toISOString()

/** A valid national code from 9 digits (checksum appended). Mock: 0000000<d>… scripts the result by d. */
function code(nine: string) {
  let s = 0
  for (let i = 0; i < 9; i++) s += Number(nine[i]) * (10 - i)
  const r = s % 11
  return nine + String(r < 2 ? r : 11 - r)
}
const MATCH = code('000000011')
const MISMATCH = code('000000021')
const UNAVAILABLE = code('000000031')
const TIMEOUT = code('000000051')
const PENDING = code('000000061')
const REAL_LOOKING = code('127458391')

let seq = 0
async function world() {
  const cm = await loginAs(['catalog_manager'])
  const boss = await loginAs(['super_admin'])
  const rev = await loginAs(['risk_reviewer'])
  const g = (await call('POST', '/api/admin/products', cm.headers, { nameFa: 'بازی', nameEn: `Kyc Arena ${++seq}`, unitName: 'سکه', categories: ['mobile-games'], platforms: ['mobile'], regions: ['global'], status: 'published' })).json().game
  await call('POST', `/api/admin/products/${g.id}/fields`, cm.headers, { key: 'player_id', label: 'آی‌دی', type: 'number', required: true })
  const s = (await call('POST', '/api/admin/suppliers', cm.headers, { name: `تأمین ${seq}`, kind: 'distributor', provenance: 'قرارداد آزمایشی' })).json().supplier
  /** A sellable fixed-price package (approved review, listed, 100 units). */
  const pkg = async (priceIrr: string) => {
    const p = (await call('POST', `/api/admin/products/${g.id}/packages`, cm.headers, { label: `P${++seq}`, platform: 'mobile', region: 'global', fulfillmentType: 'player_topup', etaMinutes: 30, priceMode: 'fixed', priceIrr })).json().package
    const rv = (await call('POST', `/api/admin/packages/${p.id}/reviews`, cm.headers, { supplierId: s.id, publisherTermsRef: 'T', evidenceRef: 'E', supplyPath: 'S', fulfillmentType: 'player_topup', regions: ['global'], platforms: ['mobile'], pspCategoryAccepted: true, reviewDueAt: future() })).json().review
    expect((await call('POST', `/api/admin/reviews/${rv.id}/decision`, boss.headers, { decision: 'approved' })).statusCode).toBe(200)
    expect((await call('POST', '/api/admin/inventory/batches', cm.headers, { packageId: p.id, supplierId: s.id, currency: 'IRR', amountPaid: '100000', fees: '0', unitsReceived: 100, invoiceRef: 'INV', region: 'global', purchasedAt: new Date().toISOString() })).statusCode).toBe(201)
    expect((await call('PATCH', `/api/admin/packages/${p.id}`, cm.headers, { listed: true })).statusCode).toBe(200)
    return p as { id: string }
  }
  const publish = async (rules: Partial<KycRuleSpec>[], o: { limits?: object; outage?: 'manual' | 'wait'; levels?: object } = {}) => {
    const cur = (await call('GET', '/api/admin/kyc/policy', boss.headers)).json().policy
    const r = await call('POST', '/api/admin/kyc/policies', boss.headers, { baseVersion: cur.version, note: 'test', levels: o.levels ?? DEFAULT_LEVELS, limits: o.limits ?? DEFAULT_LIMITS, outage: o.outage ?? 'manual', rules })
    expect(r.statusCode, r.body).toBe(201)
    return r.json().policy
  }
  const quote = async (h: H, lines: [string, number][]) => {
    const r = await call('POST', '/api/checkout/quote', h, { lines: lines.map(([packageId, quantity]) => ({ packageId, quantity })) })
    expect(r.statusCode, r.body).toBe(201)
    return r.json().quote as { id: string; totalIrr: string }
  }
  const gate = async (h: H, quoteId: string) => {
    const r = await call('POST', '/api/kyc/gate', h, { quoteId })
    expect(r.statusCode, r.body).toBe(200)
    return r.json().evaluation
  }
  const start = (h: H, nationalCode: string) => call('POST', '/api/kyc/start', h, { level: 2, nationalCode, consent: true, consentVersion: KYC_CONSENT.version })
  return { cm, boss, rev, g, pkg, publish, quote, gate, start }
}
const total = (amountIrr: string, o: Partial<KycRuleSpec> = {}): Partial<KycRuleSpec> => ({ key: 'total', name: 'جمع سبد', operator: 'AND', conditions: [{ type: 'cart_total', op: 'gte', amountIrr }], requiredLevel: 2, message: 'جمع سبد بالاست', ...o })
const item = (amountIrr: string, o: Partial<KycRuleSpec> = {}): Partial<KycRuleSpec> => ({ key: 'item', name: 'قلم گران', operator: 'AND', conditions: [{ type: 'line_unit_price', op: 'gte', amountIrr, extended: false }], requiredLevel: 3, message: 'یک قلم گران است', ...o })

describe('policy versions and permissions', () => {
  it('settings publishes immutable versions; stale base refused; reviewers read and simulate; others refused', async () => {
    const w = await world()
    const v1 = await w.publish([total('10000000')], { limits: { ...DEFAULT_LIMITS, cartCap: { on: true, caps: { '1': '5000000', '2': '50000000', '3': null } } } })
    expect(v1.version).toBe(1)
    expect(v1.rules.map((r: { key: string; origin: string }) => `${r.origin}:${r.key}`).sort()).toEqual(['custom:total', 'limits:limits.cart.l1', 'limits:limits.cart.l2'])
    const stale = await call('POST', '/api/admin/kyc/policies', w.boss.headers, { baseVersion: 0, note: 'x', levels: DEFAULT_LEVELS, limits: DEFAULT_LIMITS, outage: 'manual', rules: [] })
    expect(stale.statusCode).toBe(409)
    // A reserved key, an unordered cap ladder or an L3 "auto" method is refused.
    expect((await call('POST', '/api/admin/kyc/policies', w.boss.headers, { baseVersion: 1, note: 'x', levels: DEFAULT_LEVELS, limits: DEFAULT_LIMITS, outage: 'manual', rules: [total('1', { key: 'limits.x' })] })).statusCode).toBe(422)
    expect((await call('POST', '/api/admin/kyc/policies', w.boss.headers, { baseVersion: 1, note: 'x', levels: DEFAULT_LEVELS, limits: { ...DEFAULT_LIMITS, cartCap: { on: true, caps: { '1': '50000000', '2': '5000000', '3': null } } }, outage: 'manual', rules: [] })).statusCode).toBe(422)
    expect((await call('POST', '/api/admin/kyc/policies', w.boss.headers, { baseVersion: 1, note: 'x', levels: DEFAULT_LEVELS.map((l) => (l.level === 3 ? { ...l, method: 'auto' } : l)), limits: DEFAULT_LIMITS, outage: 'manual', rules: [] })).statusCode).toBe(422)

    expect((await call('GET', '/api/admin/kyc/policy', w.rev.headers)).statusCode).toBe(200)
    expect((await call('POST', '/api/admin/kyc/policies', w.rev.headers, { baseVersion: 1, note: 'x', levels: DEFAULT_LEVELS, limits: DEFAULT_LIMITS, outage: 'manual', rules: [] })).statusCode).toBe(403)
    const sim = await call('POST', '/api/admin/kyc/policies/test', w.rev.headers, { lines: [{ unitPriceIrr: '30000000', quantity: 2 }] })
    expect(sim.json().decision).toMatchObject({ outcome: 'KYC_REQUIRED', requiredLevel: 3, deciding: 'limits.cart.l2' })
    for (const role of ['support_agent', 'catalog_manager', 'pricing_manager', 'finance_admin', 'fulfillment_operator'] as const) {
      const h = (await loginAs([role])).headers
      expect((await call('GET', '/api/admin/kyc/policy', h)).statusCode).toBe(403)
      expect((await call('POST', '/api/admin/kyc/policies/test', h, { lines: [{ unitPriceIrr: '10', quantity: 1 }] })).statusCode).toBe(403)
      expect((await call('GET', '/api/admin/verifications', h)).statusCode).toBe(403)
    }
    const cust = await loginAs(['customer'])
    expect((await call('GET', '/api/admin/kyc/policy', cust.headers)).statusCode).toBe(403)
    expect((await call('GET', '/api/admin/kyc/policy')).statusCode).toBe(401)
    // Staff without MFA in this session are refused too.
    expect((await call('GET', '/api/admin/kyc/policy', (await loginAs(['super_admin'], { mfa: false })).headers)).statusCode).toBe(403)

    // Versions and rules are immutable rows; the publish is audited.
    await expect(testDb.execute(sql`update kyc_rules set required_level = 1`)).rejects.toThrow()
    await expect(testDb.execute(sql`delete from kyc_rule_sets`)).rejects.toThrow()
    const [a] = await testDb.select().from(auditEvents).where(eq(auditEvents.action, 'kyc.policy.publish'))
    expect(a!.metadata).toMatchObject({ version: 1, previousVersion: 0, added: expect.arrayContaining(['total']) })
  })

  it('the simulator explains each condition with the measured amount and stores nothing', async () => {
    const w = await world()
    const rules = [
      { key: 'combo', name: 'ترکیبی', operator: 'AND', conditions: [{ type: 'cart_total', op: 'gte', amountIrr: '10000000' }, { type: 'sku_high_risk' }], requiredLevel: 3, message: 'هر دو' },
    ]
    const r = (await call('POST', '/api/admin/kyc/policies/test', w.boss.headers, { rules, lines: [{ unitPriceIrr: '12000000', quantity: 1, highRisk: false }] })).json()
    expect(r).toMatchObject({ simulated: true, inline: true, decision: { outcome: 'READY_FOR_PAYMENT', requiredLevel: 1 } })
    expect(r.decision.notMatched[0].conditions).toEqual([
      { type: 'cart_total', matched: true, actual: '12000000', threshold: '10000000' },
      { type: 'sku_high_risk', matched: false },
    ])
    const both = (await call('POST', '/api/admin/kyc/policies/test', w.boss.headers, { rules, lines: [{ unitPriceIrr: '12000000', quantity: 1, highRisk: true }] })).json()
    expect(both.decision).toMatchObject({ outcome: 'KYC_REQUIRED', requiredLevel: 3, messageFa: 'هر دو' })
    expect((await testDb.select().from(kycEvaluations)).length).toBe(0)
  })
})

describe('checkout gate on real quotes', () => {
  it('total >= A, single item >= B, always-check at any price, AND/OR, highest level wins; decision persisted with rule ids and versions', async () => {
    const w = await world()
    const cheap = await w.pkg('2000000')
    const pricey = await w.pkg('8000000')
    const tiny = await w.pkg('10')
    const policy = await w.publish([
      total('10000000'),
      item('8000000'),
      { key: 'combo-and', name: 'و', operator: 'AND', conditions: [{ type: 'cart_total', op: 'gte', amountIrr: '4000000' }, { type: 'sku_high_risk' }], requiredLevel: 2, message: 'و' },
    ])
    const c = await loginAs(['customer'])
    // 4 × 2,000,000 = 8,000,000 < A: nothing.
    expect(await w.gate(c.headers, (await w.quote(c.headers, [[cheap.id, 4]])).id)).toMatchObject({ outcome: 'READY_FOR_PAYMENT', requiredLevel: 1, paymentAllowed: true })
    // 5 × 2,000,000 = A: total rule.
    const byTotal = await w.gate(c.headers, (await w.quote(c.headers, [[cheap.id, 5]])).id)
    expect(byTotal).toMatchObject({ outcome: 'KYC_REQUIRED', requiredLevel: 2, deciding: 'total', amounts: { cartTotalIrr: '10000000' } })
    // One 8,000,000 item, total below A: item rule alone (L3).
    const byItem = await w.gate(c.headers, (await w.quote(c.headers, [[pricey.id, 1]])).id)
    expect(byItem).toMatchObject({ outcome: 'KYC_REQUIRED', requiredLevel: 3, deciding: 'item' })
    expect(byItem.matched.map((m: { key: string }) => m.key)).toEqual(['item'])
    // Both: highest wins.
    const both = await w.gate(c.headers, (await w.quote(c.headers, [[pricey.id, 1], [cheap.id, 1]])).id)
    expect(both).toMatchObject({ requiredLevel: 3, deciding: 'item' })
    expect(both.matched.map((m: { key: string }) => m.key)).toEqual(['item', 'total'])

    // Always-check: 10 IRR still needs L2. Flags are a `settings` policy change; `edit` can't set them.
    expect((await call('PATCH', `/api/admin/kyc/packages/${tiny.id}`, w.cm.headers, { alwaysCheck: true })).statusCode).toBe(403)
    expect((await call('PATCH', `/api/admin/kyc/packages/${tiny.id}`, w.boss.headers, { alwaysCheck: true })).statusCode).toBe(200)
    expect(await w.gate(c.headers, (await w.quote(c.headers, [[tiny.id, 1]])).id)).toMatchObject({ outcome: 'KYC_REQUIRED', requiredLevel: 2, matched: [{ source: 'sku', mandatory: true }] })

    // AND: 4,000,000 alone does not trigger; with a high-risk game both match.
    const andQuote = async () => (await w.quote(c.headers, [[cheap.id, 2]])).id
    expect((await w.gate(c.headers, await andQuote())).requiredLevel).toBe(1)
    expect((await call('PATCH', `/api/admin/kyc/games/${w.g.id}`, w.boss.headers, { highRisk: true })).statusCode).toBe(200)
    const anded = await w.gate(c.headers, await andQuote())
    expect(anded).toMatchObject({ requiredLevel: 2, deciding: 'combo-and' })

    // Persisted: matched rule ids/versions, amounts and the snapshot (no national code, no phone).
    const [row] = await testDb.select().from(kycEvaluations).where(eq(kycEvaluations.id, anded.id))
    expect(row).toMatchObject({ ruleSetVersion: policy.version, outcome: 'KYC_REQUIRED', requiredLevel: 2 })
    const ruleId = policy.rules.find((r: { key: string }) => r.key === 'combo-and').id
    expect((row!.decision as { matched: { ruleId: string; ruleSetVersion: number }[] }).matched[0]).toMatchObject({ ruleId, ruleSetVersion: 1 })
    // Whole-number phones only: the snapshot's accountAgeHours float (e.g. 0.00020944444444444445) can hold "09…".
    expect(JSON.stringify(row!.snapshot)).not.toMatch(/\+98\d|(?<![\d.])09\d{9}(?!\d)/)

    // The gate never accepts payment and cannot be reached without a valid own quote.
    const other = await loginAs(['customer'])
    expect((await call('POST', '/api/kyc/gate', other.headers, { quoteId: anded.quoteId })).statusCode).toBe(404)
    expect((await call('POST', '/api/kyc/gate', {}, { quoteId: anded.quoteId })).statusCode).toBe(401)
  })

  it('rolling spend catches split orders, parallel commits are serialised, and a re-check never double counts', async () => {
    const w = await world()
    const p = await w.pkg('3000000')
    await w.publish([{ key: 'split', name: 'مجموع ۲۴ ساعت', operator: 'AND', conditions: [{ type: 'rolling_spend', window: '24h', op: 'gte', amountIrr: '9000000' }], requiredLevel: 2, message: 'مجموع خرید ۲۴ ساعت' }])
    const c = await loginAs(['customer'])
    const commit = async () => {
      const q = await w.quote(c.headers, [[p.id, 1]])
      return evaluateCheckout(testDb, c.user.id, await loadValidQuote(testDb, app.config, q.id, c.user.id), { commit: true })
    }
    const first = await commit()
    expect(first.outcome).toBe('READY_FOR_PAYMENT')
    // Re-checking the same committed quote: still 3,000,000 in the window, not 6,000,000.
    const again = await evaluateCheckout(testDb, c.user.id, await loadValidQuote(testDb, app.config, first.quoteId!, c.user.id), { commit: true })
    expect(again.amounts.spendIrr['24h']).toBe('3000000')
    // Two parallel split orders: 3 + 3 + 3 reaches 9,000,000, so only one of them may pass.
    const [a, b] = await Promise.all([commit(), commit()])
    expect([a.outcome, b.outcome].sort()).toEqual(['KYC_REQUIRED', 'READY_FOR_PAYMENT'])
    expect((await testDb.select().from(kycExposures).where(eq(kycExposures.userId, c.user.id))).length).toBe(2)
    // The next split order is caught too, whatever the cart size.
    expect((await commit()).outcome).toBe('KYC_REQUIRED')
    // A cancelled/expired unpaid order (BIXY-05) voids its exposure and stops counting; voiding twice is a no-op.
    const passed = a.outcome === 'READY_FOR_PAYMENT' ? a : b
    expect(await voidExposure(testDb, passed.quoteId)).toBe(true)
    expect(await voidExposure(testDb, passed.quoteId)).toBe(false)
    expect((await commit()).outcome).toBe('READY_FOR_PAYMENT')
  })
})

describe('verification requests and the provider', () => {
  it('mock match grants L2 and opens the gate; the national code is only stored encrypted while open, never in rows, audit or logs', async () => {
    const w = await world()
    const p = await w.pkg('2000000')
    await w.publish([total('2000000')])
    const c = await loginAs(['customer'])
    const q = await w.quote(c.headers, [[p.id, 1]])
    const ev = await w.gate(c.headers, q.id)
    expect(ev.outcome).toBe('KYC_REQUIRED')
    expect((await call('POST', '/api/kyc/start', c.headers, { level: 2, nationalCode: MATCH, consent: false, consentVersion: KYC_CONSENT.version })).statusCode).toBe(422)
    expect((await call('POST', '/api/kyc/start', c.headers, { level: 2, nationalCode: '1234567890', consent: true, consentVersion: KYC_CONSENT.version })).json().errorCode).toBe('INVALID_NATIONAL_CODE')
    expect((await call('POST', '/api/kyc/start', c.headers, { level: 3, consent: true, consentVersion: KYC_CONSENT.version })).json().errorCode).toBe('KYC_LEVEL_NOT_ALLOWED')
    // Persian digits are normalised.
    const persian = MATCH.replace(/\d/g, (d) => String.fromCharCode(0x6f0 + Number(d)))
    const r = await call('POST', '/api/kyc/start', c.headers, { level: 2, nationalCode: persian, consent: true, consentVersion: KYC_CONSENT.version, evaluationId: ev.id })
    expect(r.statusCode, r.body).toBe(201)
    expect(r.json().request).toMatchObject({ status: 'approved', source: 'provider', providerResult: 'match', nationalCodeMasked: `******${MATCH.slice(-4)}` })
    expect((await call('GET', '/api/kyc/status', c.headers)).json()).toMatchObject({ level: 2, canRequest: [3], mock: true, consent: { version: KYC_CONSENT.version } })
    expect(await w.gate(c.headers, q.id)).toMatchObject({ outcome: 'READY_FOR_PAYMENT', currentLevel: 2 })

    const rows = JSON.stringify([await testDb.select().from(kycRequests), await testDb.select().from(kycProfiles), await testDb.select().from(auditEvents), await testDb.select().from(kycEvaluations)])
    expect(rows).not.toContain(MATCH)
    expect(await testDb.select().from(kycIdentityVault)).toEqual([]) // deleted at the decision
    // Whole-number match only: float noise in responseTime (e.g. 3.4000000001164153) can contain the digits.
    expect(logs.filter((l) => new RegExp(`(?<![\\d.])${MATCH}(?!\\d)`).test(l))).toEqual([])
  })

  it('a mandatory check with the provider unavailable or timing out blocks payment and goes to the staffed queue; "wait" closes it safely', async () => {
    const w = await world()
    const p = await w.pkg('2000000')
    await w.publish([total('2000000', { mandatory: true })])
    const c = await loginAs(['customer'])
    const q = await w.quote(c.headers, [[p.id, 1]])
    const r = (await w.start(c.headers, UNAVAILABLE)).json().request
    expect(r).toMatchObject({ status: 'manual_review', source: 'provider_error', providerResult: 'unavailable' })
    expect(await w.gate(c.headers, q.id)).toMatchObject({ outcome: 'KYC_REQUIRED', paymentAllowed: false })
    expect((await w.start(c.headers, MATCH)).json().errorCode).toBe('KYC_REQUEST_OPEN')
    // The staffed route: the reviewer sees the full code while open (audited) and approves.
    const detail = (await call('GET', `/api/admin/verifications/${r.id}`, w.rev.headers)).json().request
    expect(detail).toMatchObject({ nationalCode: UNAVAILABLE, source: 'provider_error', currentLevel: 1 })
    expect((await testDb.select().from(auditEvents).where(eq(auditEvents.action, 'kyc.identity.view'))).length).toBe(1)
    expect((await call('POST', `/api/admin/verifications/${r.id}/approve`, w.rev.headers, {})).json().request.status).toBe('approved')
    expect(await w.gate(c.headers, q.id)).toMatchObject({ outcome: 'READY_FOR_PAYMENT' })
    expect((await call('GET', `/api/admin/verifications/${r.id}`, w.rev.headers)).json().request.nationalCode).toBeNull()
    // BIXY-05 (D11): the decision SMS «نتیجه احراز» goes out through the mock outbox, without the national code.
    const sms = await testDb.select().from(smsOutbox).where(and(eq(smsOutbox.phoneE164, c.user.phoneE164), eq(smsOutbox.template, 'kyc_result')))
    expect(sms.map((m) => m.body)).toEqual(['بیکسی‌شاپ: احراز هویت شما تأیید شد.'])

    // A provider that never answers: timeout → staffed queue, not a rejection.
    const slow: VerificationProvider = { name: 'mock', matchMobile: (_i, signal) => new Promise((_, rej) => signal.addEventListener('abort', () => rej(new Error('x')))), callbackKey: new MockVerificationProvider().callbackKey }
    const slowApp = await buildApp(testConfig(), { db: testDb, kyc: { provider: slow, timeoutMs: 50 } })
    const c2 = await loginAs(['customer'])
    expect((await call('POST', '/api/kyc/start', c2.headers, { level: 2, nationalCode: TIMEOUT, consent: true, consentVersion: KYC_CONSENT.version }, slowApp)).json().request).toMatchObject({ status: 'manual_review', source: 'provider_error', providerResult: 'timeout' })
    await slowApp.close()

    // Outage mode "wait": the request closes (no level, nothing kept) and the customer can try again later.
    await w.publish([total('2000000', { mandatory: true })], { outage: 'wait' })
    const c3 = await loginAs(['customer'])
    const waited = (await w.start(c3.headers, UNAVAILABLE)).json().request
    expect(waited).toMatchObject({ status: 'provider_unavailable', source: 'provider_error' })
    expect((await call('GET', '/api/kyc/status', c3.headers)).json()).toMatchObject({ level: 1, canRequest: [2] })
    expect(await testDb.select().from(kycIdentityVault).where(eq(kycIdentityVault.requestId, waited.id))).toEqual([])
  })

  it('a mismatched national code escalates to staff with a risk flag; reject needs a reason; one appeal', async () => {
    const w = await world()
    const c = await loginAs(['customer'])
    const r = (await w.start(c.headers, MISMATCH)).json().request
    expect(r).toMatchObject({ status: 'manual_review', source: 'provider', providerResult: 'mismatch' })
    expect(await testDb.select({ kind: riskFlags.kind }).from(riskFlags).where(eq(riskFlags.userId, c.user.id))).toEqual([{ kind: 'identity_mismatch' }])
    expect((await call('GET', '/api/kyc/status', c.headers)).json()).toMatchObject({ level: 1, canRequest: [] })
    const q = (await call('GET', '/api/admin/verifications?tab=open', w.rev.headers)).json()
    expect(q.items.map((i: { id: string }) => i.id)).toContain(r.id)
    expect(JSON.stringify(q)).not.toContain(MISMATCH) // the list never carries the full code
    expect((await call('POST', `/api/admin/verifications/${r.id}/reject`, w.rev.headers, {})).statusCode).toBe(422) // D11: reason required
    const rej = (await call('POST', `/api/admin/verifications/${r.id}/reject`, w.rev.headers, { reasonId: 'mismatch', message: 'با پشتیبانی تماس بگیرید' })).json().request
    expect(rej).toMatchObject({ status: 'rejected', reasonId: 'mismatch', appealable: true })
    expect((await call('POST', `/api/admin/verifications/${r.id}/approve`, w.rev.headers, {})).statusCode).toBe(409)
    // The full code was deleted at the rejection: an L2 appeal sends it again, and the reviewer sees it.
    expect((await call('POST', `/api/kyc/requests/${r.id}/appeal`, c.headers, { message: 'شماره به نام خودم است' })).statusCode).toBe(422)
    const ap = await call('POST', `/api/kyc/requests/${r.id}/appeal`, c.headers, { message: 'شماره به نام خودم است', nationalCode: MISMATCH })
    expect(ap.json().request).toMatchObject({ status: 'manual_review', appealOf: r.id, nationalCodeMasked: `******${MISMATCH.slice(-4)}` })
    expect((await call('GET', `/api/admin/verifications/${ap.json().request.id}`, w.rev.headers)).json().request.nationalCode).toBe(MISMATCH)
    expect((await call('POST', `/api/kyc/requests/${r.id}/appeal`, c.headers, { message: 'دوباره', nationalCode: MISMATCH })).statusCode).toBe(409)
    expect((await call('POST', `/api/kyc/requests/${r.id}/appeal`, (await loginAs(['customer'])).headers, { message: 'مال من نیست' })).statusCode).toBe(404)
    // request-changes: reason required, the customer may start again.
    const done = (await call('POST', `/api/admin/verifications/${ap.json().request.id}/request-changes`, w.rev.headers, { reasonId: 'incomplete' })).json().request
    expect(done.status).toBe('changes_requested')
    expect((await call('GET', '/api/kyc/status', c.headers)).json().canRequest).toEqual([2])
    // A real-looking code never "matches" in the mock: it goes to staff.
    expect((await w.start((await loginAs(['customer'])).headers, REAL_LOOKING)).json().request).toMatchObject({ status: 'manual_review', providerResult: 'manual_review' })
  })

  it('after a rejection a fresh code goes to staff, and one identity never backs two verified accounts (provider or manual)', async () => {
    const w = await world()
    // A rejected customer cannot get an automatic match with a different code.
    const c = await loginAs(['customer'])
    const first = (await w.start(c.headers, REAL_LOOKING)).json().request
    expect((await call('POST', `/api/admin/verifications/${first.id}/reject`, w.rev.headers, { reasonId: 'other' })).statusCode).toBe(200)
    const again = (await w.start(c.headers, code('000000012'))).json().request
    expect(again).toMatchObject({ status: 'manual_review', source: 'manual', providerResult: null })
    expect((await call('GET', '/api/kyc/status', c.headers)).json().level).toBe(1)
    expect((await call('POST', `/api/admin/verifications/${again.id}/request-changes`, w.rev.headers, { reasonId: 'incomplete' })).statusCode).toBe(200)

    // Account A verifies MATCH; B with the same code is flagged on the provider path…
    const a = await loginAs(['customer'])
    expect((await w.start(a.headers, MATCH)).json().request.status).toBe('approved')
    const b = await loginAs(['customer'])
    const dup = (await w.start(b.headers, MATCH)).json().request
    expect(dup.status).toBe('manual_review')
    // …and the reviewer cannot approve it either (the flag is in the detail).
    const detail = (await call('GET', `/api/admin/verifications/${dup.id}`, w.rev.headers)).json().request
    expect(detail.openFlags.map((f: { kind: string }) => f.kind)).toContain('duplicate_identity')
    expect((await call('POST', `/api/admin/verifications/${dup.id}/approve`, w.rev.headers, {})).json()).toMatchObject({ errorCode: 'CONFLICT', details: { reason: 'DUPLICATE_IDENTITY' } })
    expect((await call('GET', '/api/kyc/status', b.headers)).json().level).toBe(1)
    // The rejected customer's manual request with A's code is flagged at submission and refused at approval.
    const open = (await w.start(c.headers, MATCH)).json().request
    expect(open).toMatchObject({ status: 'manual_review', source: 'manual' })
    expect(await testDb.select({ kind: riskFlags.kind }).from(riskFlags).where(eq(riskFlags.userId, c.user.id))).toEqual([{ kind: 'duplicate_identity' }])
    expect((await call('POST', `/api/admin/verifications/${open!.id}/approve`, w.rev.headers, {})).statusCode).toBe(409)
    // The database refuses a second verified profile for the same identity even if the service check were skipped.
    const [pa] = await testDb.select().from(kycProfiles).where(eq(kycProfiles.userId, a.user.id))
    await expect(testDb.insert(kycProfiles).values({ userId: b.user.id, level: 2, source: 'manual', nationalCodeHash: pa!.nationalCodeHash })).rejects.toThrow()
  })

  it('provider callback: only a signed, fresh, first-seen event changes a pending request; browsers and staff cannot forge it', async () => {
    const w = await world()
    const c = await loginAs(['customer'])
    const r = (await w.start(c.headers, PENDING)).json().request
    expect(r.status).toBe('provider_pending')
    const [row] = await testDb.select().from(kycRequests).where(eq(kycRequests.id, r.id))
    const key = new MockVerificationProvider().callbackKey(app.config)
    const send = (body: object, o: { ts?: number; sig?: string; headers?: H } = {}) => {
      const raw = JSON.stringify(body)
      const ts = String(o.ts ?? Math.floor(Date.now() / 1000))
      return app.inject({ method: 'POST', url: '/api/kyc/provider-callback', headers: { 'content-type': 'application/json', 'x-kyc-timestamp': ts, 'x-kyc-signature': o.sig ?? callbackSignature(key, ts, raw), ...o.headers }, payload: raw })
    }
    const ev = { eventId: 'evt-00000001', providerRef: row!.providerRef!, result: 'match' }
    expect((await send(ev, { sig: 'x'.repeat(64) })).statusCode).toBe(401)
    expect((await send(ev, { ts: Math.floor(Date.now() / 1000) - 3600 })).statusCode).toBe(401)
    // A signed body that is then altered no longer verifies.
    const ts = String(Math.floor(Date.now() / 1000))
    const tampered = await app.inject({ method: 'POST', url: '/api/kyc/provider-callback', headers: { 'content-type': 'application/json', 'x-kyc-timestamp': ts, 'x-kyc-signature': callbackSignature(key, ts, JSON.stringify({ ...ev, result: 'mismatch' })) }, payload: JSON.stringify(ev) })
    expect(tampered.statusCode).toBe(401)
    // The customer's own session or a super admin's session adds nothing.
    for (const h of [c.headers, w.boss.headers]) expect((await send(ev, { sig: '0'.repeat(64), headers: h })).statusCode).toBe(401)
    expect((await testDb.select().from(kycRequests).where(eq(kycRequests.id, r.id)))[0]!.status).toBe('provider_pending')

    expect((await send(ev)).json()).toMatchObject({ ok: true, status: 'approved' })
    expect((await send(ev)).json()).toMatchObject({ ok: true, duplicate: true }) // replay
    expect((await send({ ...ev, eventId: 'evt-00000002', result: 'mismatch' })).json()).toMatchObject({ ignored: true })
    expect((await call('GET', '/api/kyc/status', c.headers)).json().level).toBe(2)

    // A callback that never comes does not strand the customer: staff take the pending request over, and a late
    // callback is then ignored.
    const c2 = await loginAs(['customer'])
    const stuck = (await w.start(c2.headers, PENDING)).json().request
    expect((await call('POST', `/api/admin/verifications/${stuck.id}/reject`, w.rev.headers, { reasonId: 'incomplete' })).statusCode).toBe(200)
    const [late] = await testDb.select().from(kycRequests).where(eq(kycRequests.id, stuck.id))
    expect((await send({ eventId: 'evt-00000003', providerRef: late!.providerRef!, result: 'match' })).json()).toMatchObject({ ignored: true })
    expect((await call('GET', '/api/kyc/status', c2.headers)).json().level).toBe(1)
  })
})

describe('staff cannot bypass rules', () => {
  it('only reviewers decide, never their own request; parallel decisions: one wins; mandatory rules survive exceptions; staff buy under the same rules', async () => {
    const w = await world()
    const p = await w.pkg('2000000')
    await w.publish([total('2000000', { key: 'legal', mandatory: true, requiredLevel: 2 }), item('2000000', { key: 'soft', requiredLevel: 3 })])
    const c = await loginAs(['customer'])
    const r = (await w.start(c.headers, REAL_LOOKING)).json().request
    for (const role of ['support_agent', 'catalog_manager', 'pricing_manager', 'finance_admin', 'fulfillment_operator'] as const) {
      const h = (await loginAs([role])).headers
      expect((await call('POST', `/api/admin/verifications/${r.id}/approve`, h, {})).statusCode).toBe(403)
      expect((await call('GET', `/api/admin/verifications/${r.id}`, h)).statusCode).toBe(403)
      expect((await call('POST', `/api/admin/customers/${c.user.id}/level`, h, { level: 3, reason: 'x' })).statusCode).toBe(403)
      expect((await call('POST', '/api/admin/kyc/exceptions', h, { userId: c.user.id, ruleKey: null, reason: 'x', expiresAt: future(1) })).statusCode).toBe(403)
      expect((await call('PATCH', `/api/admin/kyc/packages/${p.id}`, h, { alwaysCheck: false })).statusCode).toBe(403)
    }
    // Two reviewers decide at once: exactly one decision lands.
    const rev2 = await loginAs(['risk_reviewer'])
    const both = await Promise.all([call('POST', `/api/admin/verifications/${r.id}/approve`, w.rev.headers, {}), call('POST', `/api/admin/verifications/${r.id}/reject`, rev2.headers, { reasonId: 'other' })])
    expect(both.map((x) => x.statusCode).sort()).toEqual([200, 409])

    // A reviewer who is also a customer cannot decide, re-level or exempt themselves.
    const self = await loginAs(['risk_reviewer'])
    const own = (await w.start(self.headers, REAL_LOOKING)).json().request
    expect((await call('POST', `/api/admin/verifications/${own.id}/approve`, self.headers, {})).json().errorCode).toBe('SEPARATION_OF_DUTIES')
    expect((await call('POST', `/api/admin/customers/${self.user.id}/level`, self.headers, { level: 3, reason: 'x' })).json().errorCode).toBe('SEPARATION_OF_DUTIES')
    expect((await call('POST', '/api/admin/kyc/exceptions', self.headers, { userId: self.user.id, ruleKey: null, reason: 'x', expiresAt: future(1) })).json().errorCode).toBe('SEPARATION_OF_DUTIES')

    // Exceptions: a mandatory rule cannot be named; a broad exemption waives only the non-mandatory one.
    const buyer = await loginAs(['customer'])
    expect((await call('POST', '/api/admin/kyc/exceptions', w.rev.headers, { userId: buyer.user.id, ruleKey: 'legal', reason: 'x', expiresAt: future(1) })).json()).toMatchObject({ errorCode: 'FORBIDDEN', details: { reason: 'MANDATORY_RULE' } })
    expect((await call('POST', '/api/admin/kyc/exceptions', w.rev.headers, { userId: buyer.user.id, ruleKey: null, reason: 'x', expiresAt: future(60) })).statusCode).toBe(422) // max 30 days
    // A broad exemption waives caps and review holds: super admin only; a reviewer may waive one named rule.
    expect((await call('POST', '/api/admin/kyc/exceptions', w.rev.headers, { userId: buyer.user.id, ruleKey: null, reason: 'x', expiresAt: future(1) })).json()).toMatchObject({ errorCode: 'FORBIDDEN', details: { reason: 'BROAD_EXCEPTION_SUPER_ADMIN' } })
    expect((await call('POST', '/api/admin/kyc/exceptions', w.boss.headers, { userId: buyer.user.id, ruleKey: null, reason: 'تأیید شده توسط مدیر', expiresAt: future(1) })).statusCode).toBe(201)
    const ev = await w.gate(buyer.headers, (await w.quote(buyer.headers, [[p.id, 1]])).id)
    expect(ev).toMatchObject({ outcome: 'KYC_REQUIRED', requiredLevel: 2, deciding: 'legal' })
    expect(ev.matched.find((m: { key: string }) => m.key === 'soft').waivedBy).toBeTruthy()
    expect(ev.matched.find((m: { key: string }) => m.key === 'legal').waivedBy).toBeNull()

    // A super admin buying for themselves meets the same rules (no staff exemption).
    const boss = w.boss
    expect(await w.gate(boss.headers, (await w.quote(boss.headers, [[p.id, 1]])).id)).toMatchObject({ outcome: 'KYC_REQUIRED', requiredLevel: 3 })

    // Level change: reviewer with a reason, audited; risk flag resolve is not for oneself.
    expect((await call('POST', `/api/admin/customers/${buyer.user.id}/level`, w.rev.headers, { level: 3, reason: 'بررسی حضوری' })).statusCode).toBe(200)
    expect(await w.gate(buyer.headers, (await w.quote(buyer.headers, [[p.id, 1]])).id)).toMatchObject({ outcome: 'READY_FOR_PAYMENT' })
    const [lv] = await testDb.select().from(auditEvents).where(eq(auditEvents.action, 'kyc.level.change'))
    expect(lv).toMatchObject({ actorUserId: w.rev.user.id, targetId: buyer.user.id, metadata: { from: 1, to: 3, reason: 'بررسی حضوری' } })
    const flag = (await call('POST', '/api/admin/kyc/risk-flags', rev2.headers, { userId: w.rev.user.id, kind: 'manual', note: 'بررسی' })).json()
    expect((await call('POST', `/api/admin/kyc/risk-flags/${flag.id}/resolve`, w.rev.headers, { note: 'رفع' })).json().errorCode).toBe('SEPARATION_OF_DUTIES')
  })

  it('PII: the customers list masks phones without verification/finance and carries no national code; reviewer decisions are append-only', async () => {
    const w = await world()
    const c = await loginAs(['customer'])
    const r = (await w.start(c.headers, REAL_LOOKING)).json().request
    const support = await loginAs(['support_agent'])
    const list = (await call('GET', '/api/admin/customers', support.headers)).json()
    const me = list.customers.find((x: { id: string }) => x.id === c.user.id)
    expect(me).toMatchObject({ kycLevel: 1, accountTotalIrr: '0' })
    expect(me.phone).toMatch(/^09\d\d\*\*\*\d{4}$/)
    expect(JSON.stringify(list)).not.toContain(REAL_LOOKING)
    expect(list.customers.some((x: { id: string }) => x.id === w.boss.user.id)).toBe(false) // staff are not customers
    expect((await call('GET', '/api/admin/customers', c.headers)).statusCode).toBe(403)
    expect((await call('GET', `/api/admin/customers/${c.user.id}/kyc`, support.headers)).statusCode).toBe(403)
    // Customer status never shows the full code.
    expect(JSON.stringify((await call('GET', '/api/kyc/status', c.headers)).json())).not.toContain(REAL_LOOKING)
    await call('POST', `/api/admin/verifications/${r.id}/approve`, w.rev.headers, {})
    await expect(testDb.execute(sql`update kyc_review_decisions set decision = 'reject'`)).rejects.toThrow()
    const kyc = (await call('GET', `/api/admin/customers/${c.user.id}/kyc`, w.rev.headers)).json()
    expect(kyc).toMatchObject({ level: 2, source: 'manual' })
    expect(kyc.nationalCodeMasked).toBe(`******${REAL_LOOKING.slice(-4)}`)
  })
})
