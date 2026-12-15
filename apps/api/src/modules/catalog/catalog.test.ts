import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type { FastifyInstance } from 'fastify'
import { eq, sql } from 'drizzle-orm'
import { buildApp } from '../../app'
import { auditEvents, categories, inventoryUnits, policyReviews, supplierBatches } from '../../db/schema'
import { loginAs, makeApp, testConfig, testDb } from '../../../test/helpers'
import { holdStock, releaseExpiredHolds, releaseHold } from './inventory'
import { seedDemo } from '../../cli/seed-demo'

let app: FastifyInstance
beforeAll(async () => {
  app = await makeApp()
})
afterAll(async () => {
  await app.close()
})
beforeEach(async () => {
  // The migration seeds these; the per-test truncate empties them.
  await testDb.insert(categories).values([
    { slug: 'mobile-games', titleFa: 'بازی موبایل', sort: 1 },
    { slug: 'gift-cards', titleFa: 'گیفت‌کارت', sort: 3 },
  ])
})

type H = Record<string, string>
const call = (method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE', url: string, headers: H = {}, payload?: unknown) =>
  app.inject({ method, url, headers, ...(payload !== undefined ? { payload: payload as object } : {}) })

const future = (days = 90) => new Date(Date.now() + days * 86_400_000).toISOString()
const GAME = { nameFa: 'بازی آزمایشی', nameEn: 'Test Arena', unitName: 'سکه', categories: ['mobile-games'], platforms: ['mobile'], regions: ['global', 'turkey'] }
const PKG = { label: '325', platform: 'mobile', region: 'global', fulfillmentType: 'player_topup', etaMinutes: 30, priceMode: 'fixed', priceIrr: '4446090' }
const SUPPLIER = { name: 'تأمین‌کننده آزمایشی', kind: 'distributor', provenance: 'قرارداد توزیع شماره ۱۲ (آزمایشی)' }
const review = (supplierId: string, over: object = {}) => ({
  supplierId,
  publisherTermsRef: 'https://example.test/terms#resale',
  evidenceRef: 'DOC-2026-001',
  supplyPath: 'distributor → BixyShop',
  fulfillmentType: 'player_topup',
  regions: ['global'],
  platforms: ['mobile'],
  pspCategoryAccepted: true,
  pspRef: 'PSP-letter-7',
  reviewDueAt: future(),
  ...over,
})

let supplierSeq = 0
/** A catalog manager's game + package + supplier; optionally approved by a second (super_admin) person and listed. */
async function setup(opts: { approve?: boolean; list?: boolean; game?: object; pkg?: object; field?: boolean; publish?: boolean } = {}) {
  const cm = await loginAs(['catalog_manager'])
  const boss = await loginAs(['super_admin'])
  const g = (await call('POST', '/api/admin/products', cm.headers, { ...GAME, status: opts.publish === false ? 'draft' : 'published', ...opts.game })).json().game
  const p = (await call('POST', `/api/admin/products/${g.id}/packages`, cm.headers, { ...PKG, ...opts.pkg })).json().package
  if (opts.field !== false)
    await call('POST', `/api/admin/products/${g.id}/fields`, cm.headers, { key: 'player_id', label: 'آی‌دی بازیکن', type: 'number', required: true, minLength: 8, maxLength: 12 })
  const s = (await call('POST', '/api/admin/suppliers', cm.headers, { ...SUPPLIER, name: `تأمین‌کننده ${++supplierSeq}` })).json().supplier
  let reviewId: string | undefined
  if (opts.approve) {
    const fType = (opts.pkg as { fulfillmentType?: string } | undefined)?.fulfillmentType ?? 'player_topup'
    reviewId = (await call('POST', `/api/admin/packages/${p.id}/reviews`, cm.headers, review(s.id, { fulfillmentType: fType }))).json().review.id
    expect((await call('POST', `/api/admin/reviews/${reviewId}/decision`, boss.headers, { decision: 'approved' })).statusCode).toBe(200)
  }
  if (opts.list) expect((await call('PATCH', `/api/admin/packages/${p.id}`, cm.headers, { listed: true })).statusCode).toBe(200)
  return { cm, boss, g, p, s, reviewId }
}
const addBatch = (h: H, packageId: string, supplierId: string, over: object = {}) =>
  call('POST', '/api/admin/inventory/batches', h, {
    packageId,
    supplierId,
    currency: 'USD',
    amountPaid: '80.00',
    fees: '0',
    unitsReceived: 100,
    invoiceRef: 'INV-1',
    region: 'global',
    purchasedAt: new Date().toISOString(),
    ...over,
  })

describe('catalog manager: game, package, cost batch', () => {
  it('creates a game, a package and a USD cost batch with the actual per-unit cost', async () => {
    const { cm, g, p, s } = await setup({ approve: true })
    expect(g).toMatchObject({ slug: 'test-arena', status: 'published', isDemo: false })
    expect(p).toMatchObject({ label: '325', priceIrr: '4446090', listed: false, purchasable: false })
    expect(p.complianceReasons).toContain('NO_APPROVAL')
    // PRD §6.4: $100 face value bought for $80, 100 units → unit cost 0.80 USD, not 1.00.
    const r = await addBatch(cm.headers, p.id, s.id, { fees: '1.50' })
    expect(r.statusCode).toBe(201)
    expect(r.json().batch).toMatchObject({ currency: 'USD', amountPaid: '80.00', fees: '1.50', unitsReceived: 100, unitsAvailable: 100, unitCost: '0.8150' })
    const detail = (await call('GET', `/api/admin/products/${g.id}`, cm.headers)).json()
    expect(detail.packages[0]).toMatchObject({ stock: 100, lowStock: false })
    const actions = (await testDb.select({ a: auditEvents.action }).from(auditEvents)).map((x) => x.a)
    expect(actions).toEqual(expect.arrayContaining(['catalog.game.create', 'catalog.package.create', 'supplier.create', 'inventory.batch.create']))
  })

  it('handles supplier cost currencies: IRR is never multiplied by a USD rate, decimals are checked per currency', async () => {
    const { cm, p, s } = await setup()
    const irr = await addBatch(cm.headers, p.id, s.id, { currency: 'IRR', amountPaid: '8000000', fees: '0', unitsReceived: 3 })
    expect(irr.json().batch).toMatchObject({ currency: 'IRR', amountPaid: '8000000', unitCost: '2666666.6667', usdIrrRate: null })
    expect((await addBatch(cm.headers, p.id, s.id, { currency: 'IRR', amountPaid: '8000000', usdIrrRate: '900000' })).statusCode).toBe(422)
    expect((await addBatch(cm.headers, p.id, s.id, { currency: 'IRR', amountPaid: '80.5' })).statusCode).toBe(422)
    expect((await addBatch(cm.headers, p.id, s.id, { currency: 'USD', amountPaid: '80.001' })).statusCode).toBe(422)
    expect((await addBatch(cm.headers, p.id, s.id, { currency: 'EUR' })).statusCode).toBe(422)
    expect((await addBatch(cm.headers, p.id, s.id, { amountPaid: '-1' })).statusCode).toBe(422)
    // Persian digits are fine.
    expect((await addBatch(cm.headers, p.id, s.id, { amountPaid: '۸۰.۵۰' })).json().batch.amountPaid).toBe('80.50')
  })

  it('validates games and packages: region/platform outside the game, bad prices, unknown categories, slug clash', async () => {
    const { cm, g } = await setup()
    const pk = (over: object) => call('POST', `/api/admin/products/${g.id}/packages`, cm.headers, { ...PKG, ...over })
    expect((await pk({ region: 'europe' })).statusCode).toBe(422) // game sells global + turkey only
    expect((await pk({ region: 'mars' })).statusCode).toBe(422)
    expect((await pk({ platform: 'pc' })).statusCode).toBe(422)
    expect((await pk({ fulfillmentType: 'password_login' })).statusCode).toBe(422)
    expect((await pk({ priceIrr: '4446095' })).statusCode).toBe(422) // not a whole toman
    expect((await pk({ priceIrr: '12.5' })).statusCode).toBe(422)
    expect((await pk({ priceMode: 'usd', priceIrr: '1000' })).statusCode).toBe(422)
    expect((await pk({ extra: 1 })).statusCode).toBe(422)
    expect((await call('POST', '/api/admin/products', cm.headers, { ...GAME, categories: ['nope'] })).statusCode).toBe(422)
    expect((await call('POST', '/api/admin/products', cm.headers, { ...GAME, platforms: [] })).statusCode).toBe(422)
    const dup = await call('POST', '/api/admin/products', cm.headers, GAME)
    expect(dup.statusCode).toBe(409)
    expect(dup.json().errorCode).toBe('CONFLICT')
    // A game cannot drop a region its packages use.
    expect((await call('PATCH', `/api/admin/products/${g.id}`, cm.headers, { regions: ['turkey'] })).statusCode).toBe(422)
  })
})

describe('listing gate (supplier / publisher / payment acceptance)', () => {
  it('stays blocked without a completed review, and only a second person with settings can approve', async () => {
    const { cm, boss, p, s } = await setup()
    const list = () => call('PATCH', `/api/admin/packages/${p.id}`, cm.headers, { listed: true })
    let r = await list()
    expect(r.statusCode).toBe(409)
    expect(r.json()).toMatchObject({ errorCode: 'APPROVAL_REQUIRED', details: { reasons: ['NO_APPROVAL'] } })

    const sub = await call('POST', `/api/admin/packages/${p.id}/reviews`, cm.headers, review(s.id))
    expect(sub.statusCode).toBe(201)
    const id = sub.json().review.id
    expect((await list()).statusCode).toBe(409) // pending is not approved
    // The catalog manager has no `settings`; a super_admin who submitted cannot approve their own evidence.
    expect((await call('POST', `/api/admin/reviews/${id}/decision`, cm.headers, { decision: 'approved' })).statusCode).toBe(403)
    const own = (await call('POST', `/api/admin/packages/${p.id}/reviews`, boss.headers, review(s.id))).json().review.id
    const self = await call('POST', `/api/admin/reviews/${own}/decision`, boss.headers, { decision: 'approved' })
    expect(self.json().errorCode).toBe('SEPARATION_OF_DUTIES')

    expect((await call('POST', `/api/admin/reviews/${id}/decision`, boss.headers, { decision: 'approved' })).statusCode).toBe(200)
    // Double decision (or a racing second approver) is refused.
    expect((await call('POST', `/api/admin/reviews/${id}/decision`, boss.headers, { decision: 'rejected' })).statusCode).toBe(409)
    r = await list()
    expect(r.statusCode).toBe(200)
    expect(r.json().package).toMatchObject({ listed: true, complianceReasons: [], reasons: ['OUT_OF_STOCK'] })
    const [row] = await testDb.select().from(policyReviews).where(eq(policyReviews.id, id))
    expect(row).toMatchObject({ status: 'approved', submittedBy: cm.user.id, decidedBy: boss.user.id })
    expect(row!.decidedAt).toBeInstanceOf(Date)
  })

  it('an approved test fixture becomes browseable with ETA, region and availability, then purchasable with stock', async () => {
    const { cm, g, p, s } = await setup({ approve: true, list: true })
    let game = (await call('GET', `/api/games/${g.slug}`)).json().game
    expect(game.packages).toHaveLength(1)
    expect(game.packages[0]).toMatchObject({ id: p.id, etaMinutes: 30, region: 'global', regionLocked: true, fulfillmentType: 'player_topup', availability: 'out_of_stock', purchasable: false, reasons: ['OUT_OF_STOCK'], priceIrr: '4446090' })
    expect(game.packages[0].fields.map((f: { key: string }) => f.key)).toEqual(['player_id'])
    expect(game.packages[0]).not.toHaveProperty('complianceReasons')
    await addBatch(cm.headers, p.id, s.id, { unitsReceived: 3 })
    game = (await call('GET', `/api/games/${g.slug}`)).json().game
    expect(game.packages[0]).toMatchObject({ availability: 'low', purchasable: true, reasons: [] })
  })

  it('blocks bypasses: PSP not accepted, method/region mismatch, expiry, revocation, supplier suspension, demo items', async () => {
    const { cm, boss, g, p, s } = await setup()
    // Submission must match the package's method, region and platform.
    for (const over of [{ fulfillmentType: 'code' }, { regions: ['turkey'] }, { platforms: ['pc'] }, { reviewDueAt: new Date(Date.now() - 1000).toISOString() }, { evidenceRef: '' }])
      expect((await call('POST', `/api/admin/packages/${p.id}/reviews`, cm.headers, review(s.id, over))).statusCode, JSON.stringify(over)).toBe(422)

    const approve = async (over: object = {}) => {
      const id = (await call('POST', `/api/admin/packages/${p.id}/reviews`, cm.headers, review(s.id, over))).json().review.id
      expect((await call('POST', `/api/admin/reviews/${id}/decision`, boss.headers, { decision: 'approved' })).statusCode).toBe(200)
      return id as string
    }
    const list = () => call('PATCH', `/api/admin/packages/${p.id}`, cm.headers, { listed: true })
    await approve({ pspCategoryAccepted: false })
    expect((await list()).json().details.reasons).toEqual(['PSP_NOT_ACCEPTED'])

    const good = await approve()
    expect((await list()).statusCode).toBe(200)
    await addBatch(cm.headers, p.id, s.id)
    const visible = async () => (await call('GET', `/api/games/${g.slug}`)).json().game.packages.length

    expect(await visible()).toBe(1)
    // Changing the package after listing moves it outside the approval: it leaves the store at once.
    await call('PATCH', `/api/admin/packages/${p.id}`, cm.headers, { region: 'turkey' })
    expect(await visible()).toBe(0)
    await call('PATCH', `/api/admin/packages/${p.id}`, cm.headers, { region: 'global' })
    expect(await visible()).toBe(1)

    await call('PATCH', `/api/admin/suppliers/${s.id}`, cm.headers, { status: 'suspended' })
    expect(await visible()).toBe(0)
    await call('PATCH', `/api/admin/suppliers/${s.id}`, cm.headers, { status: 'active' })

    // The review date passes: sale closes without any job.
    await testDb.update(policyReviews).set({ reviewDueAt: new Date(Date.now() - 1000) }).where(eq(policyReviews.id, good))
    expect(await visible()).toBe(0)
    await testDb.update(policyReviews).set({ reviewDueAt: new Date(Date.now() + 86_400_000) }).where(eq(policyReviews.id, good))
    expect(await visible()).toBe(1)

    expect((await call('POST', `/api/admin/reviews/${good}/decision`, boss.headers, { decision: 'revoked' })).statusCode).toBe(200)
    expect(await visible()).toBe(0)

    // Fields check of a hidden package: not found.
    expect((await call('POST', `/api/packages/${p.id}/fields/check`, {}, { values: { player_id: '512345678' } })).statusCode).toBe(404)
  })

  it('only batches of the approved supplier are sellable stock (provenance binds the supply path)', async () => {
    const { cm, g, p, s } = await setup({ approve: true, list: true })
    const other = (await call('POST', '/api/admin/suppliers', cm.headers, { ...SUPPLIER, name: 'تأمین‌کننده‌ی بدون بررسی' })).json().supplier
    expect((await addBatch(cm.headers, p.id, other.id, { unitsReceived: 50 })).statusCode).toBe(201)
    const pub = async () => (await call('GET', `/api/games/${g.slug}`)).json().game.packages[0]
    expect(await pub()).toMatchObject({ purchasable: false, availability: 'out_of_stock', reasons: ['OUT_OF_STOCK'] })
    await expect(holdStock(testDb, p.id, 1)).rejects.toMatchObject({ errorCode: 'OUT_OF_STOCK' })
    const own = (await addBatch(cm.headers, p.id, s.id, { unitsReceived: 2, invoiceRef: 'INV-A' })).json().batch
    expect(await pub()).toMatchObject({ purchasable: true, availability: 'low' })
    const admin = (await call('GET', `/api/admin/packages/${p.id}`, cm.headers)).json()
    expect(admin.package).toMatchObject({ stock: 2, approvedSupplierId: s.id })
    // A hold never takes the unreviewed supplier's units, even when the approved ones run out.
    await holdStock(testDb, p.id, 2)
    await expect(holdStock(testDb, p.id, 1)).rejects.toMatchObject({ errorCode: 'OUT_OF_STOCK' })
    const rows = await testDb.select().from(supplierBatches).where(eq(supplierBatches.packageId, p.id))
    expect(Object.fromEntries(rows.map((b) => [b.id === own.id ? 'own' : 'other', b.unitsAvailable]))).toEqual({ own: 0, other: 50 })
  })

  it('approving a review supersedes older approvals: revoking the newest never revives old evidence', async () => {
    const { cm, boss, g, p, s, reviewId: first } = await setup({ approve: true, list: true })
    await addBatch(cm.headers, p.id, s.id)
    const y = (await call('POST', '/api/admin/suppliers', cm.headers, { ...SUPPLIER, name: 'تأمین‌کننده Y' })).json().supplier
    const second = (await call('POST', `/api/admin/packages/${p.id}/reviews`, cm.headers, review(y.id))).json().review.id
    expect((await call('POST', `/api/admin/reviews/${second}/decision`, boss.headers, { decision: 'approved' })).statusCode).toBe(200)
    const [old] = await testDb.select().from(policyReviews).where(eq(policyReviews.id, first!))
    expect(old).toMatchObject({ status: 'revoked', decisionNote: `superseded by ${second}` })
    // Supplier X's batch no longer counts under Y's approval.
    expect((await call('GET', `/api/games/${g.slug}`)).json().game.packages[0]).toMatchObject({ purchasable: false, reasons: ['OUT_OF_STOCK'] })
    expect((await call('POST', `/api/admin/reviews/${second}/decision`, boss.headers, { decision: 'revoked' })).statusCode).toBe(200)
    expect((await call('GET', `/api/games/${g.slug}`)).json().game.packages).toHaveLength(0)
    expect((await call('GET', `/api/admin/packages/${p.id}`, cm.headers)).json().package.complianceReasons).toEqual(['NO_APPROVAL'])
    const audit = await testDb.select().from(auditEvents).where(eq(auditEvents.action, 'catalog.review.superseded'))
    expect(audit).toHaveLength(1)
    expect(audit[0]).toMatchObject({ targetId: first, metadata: { supersededBy: second } })
  })

  it('demo items are browse-only and can never be listed; drafts are not public', async () => {
    const demo = await setup({ approve: true, publish: true })
    // isDemo is not an admin field (the seed sets it): the api refuses it.
    expect((await call('POST', '/api/admin/products', demo.cm.headers, { ...GAME, nameEn: 'Demo Try', isDemo: false })).statusCode).toBe(422)
    await testDb.execute(sql`update games set is_demo = true where id = ${demo.g.id}`)
    const r = await call('PATCH', `/api/admin/packages/${demo.p.id}`, demo.cm.headers, { listed: true })
    expect(r.json().details.reasons).toContain('DEMO')
    const pub = (await call('GET', `/api/games/${demo.g.slug}`)).json().game
    expect(pub.isDemo).toBe(true)
    expect(pub.packages[0]).toMatchObject({ purchasable: false })
    expect(pub.packages[0].reasons).toContain('DEMO')

    const draft = await call('POST', '/api/admin/products', demo.cm.headers, { ...GAME, nameEn: 'Hidden Draft', status: 'draft' })
    expect((await call('GET', `/api/games/${draft.json().game.slug}`)).statusCode).toBe(404)
  })

  it('closes checkout in production unless PRODUCTION_CHECKOUT_ENABLED (mocks never sell)', async () => {
    const { cm, g, p, s } = await setup({ approve: true, list: true })
    await addBatch(cm.headers, p.id, s.id)
    const prod = await buildApp(testConfig({ NODE_ENV: 'test' }), { db: testDb })
    prod.config.NODE_ENV = 'production' as never
    const pkg = (await prod.inject({ method: 'GET', url: `/api/games/${g.slug}` })).json().game.packages[0]
    expect(pkg).toMatchObject({ purchasable: false, reasons: ['CHECKOUT_CLOSED'] })
    await prod.close()
  })
})

describe('order fields', () => {
  it('rejects the «رمز» type, choice without options and fields of another game', async () => {
    const { cm, g } = await setup({ field: false })
    const other = await setup({ game: { nameEn: 'Other Game' }, field: false })
    const f = (body: object) => call('POST', `/api/admin/products/${g.id}/fields`, cm.headers, { label: 'x', type: 'text', ...body })
    const secret = await f({ type: 'secret', label: 'رمز اکانت' })
    expect(secret.statusCode).toBe(422)
    expect(secret.json().errorCode).toBe('FIELD_TYPE_BLOCKED')
    expect((await f({ type: 'choice', options: [] })).statusCode).toBe(422)
    expect((await f({ packageIds: [other.p.id] })).statusCode).toBe(422)
    expect((await f({ type: 'choice', options: ['گوگل', 'اپل'], key: 'login_type' })).statusCode).toBe(201)
  })

  it('checks player fields: over-specified, missing, format, length; code packages take none', async () => {
    const { p } = await setup({ approve: true, list: true })
    const check = (values: object) => call('POST', `/api/packages/${p.id}/fields/check`, {}, { values })
    expect((await check({ player_id: '۵۱۲۳۴۵۶۷۸۹' })).statusCode).toBe(200)
    const issues = async (values: object) => (await check(values)).json().details
    expect(await issues({ player_id: '5123456789', server: 'eu' })).toEqual([{ key: 'server', code: 'UNKNOWN' }])
    expect(await issues({})).toEqual([{ key: 'player_id', code: 'REQUIRED' }])
    expect(await issues({ player_id: '51234abc' })).toEqual([{ key: 'player_id', code: 'FORMAT' }])
    expect(await issues({ player_id: '1234' })).toEqual([{ key: 'player_id', code: 'LENGTH' }])
    expect(await issues({ player_id: 5123456789 })).toEqual([{ key: 'player_id', code: 'FORMAT' }])
    expect(await issues({ password: 'hunter2', player_id: '5123456789' })).toEqual([{ key: 'password', code: 'UNKNOWN' }])

    const code = await setup({ game: { nameEn: 'Gift Card Test' }, pkg: { fulfillmentType: 'code' }, approve: true, list: true })
    const r = await call('POST', `/api/packages/${code.p.id}/fields/check`, {}, { values: { player_id: '5123456789' } })
    expect(r.json().details).toEqual([{ key: 'player_id', code: 'UNKNOWN' }])
  })

  it('keeps player identifiers out of the logs', async () => {
    const lines: string[] = []
    const logged = await buildApp(testConfig({ NODE_ENV: 'test' }), { db: testDb, logStream: { write: (l) => void lines.push(l) } })
    const { p } = await setup({ approve: true, list: true })
    for (const values of [{ player_id: '5123499999' }, { player_id: '51234abc77' }])
      await logged.inject({ method: 'POST', url: `/api/packages/${p.id}/fields/check`, payload: { values } })
    expect(lines.length).toBeGreaterThan(0)
    expect(lines.join('\n')).not.toMatch(/5123499999|51234abc77/)
    await logged.close()
  })

  it('a player-ID top-up cannot be listed without a required player field', async () => {
    const { cm, boss, p, s } = await setup({ field: false })
    const id = (await call('POST', `/api/admin/packages/${p.id}/reviews`, cm.headers, review(s.id))).json().review.id
    await call('POST', `/api/admin/reviews/${id}/decision`, boss.headers, { decision: 'approved' })
    expect((await call('PATCH', `/api/admin/packages/${p.id}`, cm.headers, { listed: true })).json().details.reasons).toEqual(['NO_PLAYER_FIELD'])
  })
})

describe('code vault and stock', () => {
  it('encrypts codes, never returns them, keeps them out of audit and logs, refuses duplicates', async () => {
    const lines: string[] = []
    const logged = await buildApp(testConfig({ NODE_ENV: 'test' }), { db: testDb, logStream: { write: (l) => void lines.push(l) } })
    const { cm, p, s } = await setup({ pkg: { fulfillmentType: 'code' }, field: false })
    const codes = ['GIFT-AAAA-1111', 'GIFT-BBBB-2222']
    const r = await logged.inject({ method: 'POST', url: '/api/admin/inventory/batches', headers: cm.headers, payload: { packageId: p.id, supplierId: s.id, currency: 'USD', amountPaid: '18.00', unitsReceived: 2, invoiceRef: 'INV-C', region: 'global', purchasedAt: new Date().toISOString(), codes } })
    expect(r.statusCode).toBe(201)
    const units = await logged.inject({ method: 'GET', url: `/api/admin/inventory/units?packageId=${p.id}`, headers: cm.headers })
    const batches = await logged.inject({ method: 'GET', url: `/api/admin/inventory/batches?packageId=${p.id}`, headers: cm.headers })
    const pub = await logged.inject({ method: 'GET', url: `/api/admin/packages/${p.id}`, headers: cm.headers })
    expect(pub.json().units).toHaveLength(2)
    const audit = JSON.stringify(await testDb.select().from(auditEvents))
    const stored = JSON.stringify(await testDb.select().from(inventoryUnits))
    for (const c of codes) for (const text of [r.body, units.body, batches.body, pub.body, audit, stored, lines.join('\n')]) expect(text).not.toContain(c)
    expect(units.json().units).toHaveLength(2)
    expect(Object.keys(units.json().units[0]).sort()).toEqual(['batchId', 'createdAt', 'id', 'status'])
    const dup = await logged.inject({ method: 'POST', url: '/api/admin/inventory/batches', headers: cm.headers, payload: { packageId: p.id, supplierId: s.id, currency: 'USD', amountPaid: '9.00', unitsReceived: 1, invoiceRef: 'INV-D', region: 'global', purchasedAt: new Date().toISOString(), codes: [codes[0]] } })
    expect(dup.json()).toMatchObject({ errorCode: 'CONFLICT', details: { reason: 'DUPLICATE_CODE' } })
    expect(dup.body).not.toContain(codes[0])
    // Count mismatch, and codes on a non-code package.
    expect((await addBatch(cm.headers, p.id, s.id, { unitsReceived: 2, codes: ['ONLY-ONE-CODE'] })).statusCode).toBe(422)
    await logged.close()
  })

  it('holds are race-safe: 20 concurrent single holds on 5 units → exactly 5 succeed, no negative stock', async () => {
    const { cm, p, s } = await setup({ approve: true })
    await addBatch(cm.headers, p.id, s.id, { unitsReceived: 3 })
    await addBatch(cm.headers, p.id, s.id, { unitsReceived: 2, invoiceRef: 'INV-2' })
    const results = await Promise.allSettled(Array.from({ length: 20 }, () => holdStock(testDb, p.id, 1)))
    expect(results.filter((x) => x.status === 'fulfilled')).toHaveLength(5)
    const rejected = results.filter((x): x is PromiseRejectedResult => x.status === 'rejected')
    expect(rejected.every((x) => x.reason.errorCode === 'OUT_OF_STOCK')).toBe(true)
    const rows = await testDb.select().from(supplierBatches).where(eq(supplierBatches.packageId, p.id))
    expect(rows.map((b) => [b.unitsAvailable, b.unitsReserved])).toEqual([
      [0, 3],
      [0, 2],
    ])
    // Release puts the stock back exactly once.
    const first = results.find((x) => x.status === 'fulfilled') as PromiseFulfilledResult<{ holdId: string }>
    await Promise.all([releaseHold(testDb, first.value.holdId), releaseHold(testDb, first.value.holdId)])
    const after = await testDb.select().from(supplierBatches).where(eq(supplierBatches.packageId, p.id))
    expect(after.reduce((n, b) => n + b.unitsAvailable, 0)).toBe(1)
  })

  it('code holds reserve vault rows; concurrent voids and adjustments never double-count', async () => {
    const { cm, p, s } = await setup({ pkg: { fulfillmentType: 'code' }, field: false, approve: true })
    const codes = ['C-0001', 'C-0002', 'C-0003']
    await addBatch(cm.headers, p.id, s.id, { unitsReceived: 3, codes })
    const hold = await holdStock(testDb, p.id, 2)
    const reserved = await testDb.select().from(inventoryUnits).where(eq(inventoryUnits.holdId, hold.holdId))
    expect(reserved.map((u) => u.status)).toEqual(['reserved', 'reserved'])
    const free = (await testDb.select().from(inventoryUnits).where(eq(inventoryUnits.status, 'available')))[0]!
    const voids = await Promise.all([1, 2, 3].map(() => call('POST', `/api/admin/inventory/units/${free.id}/void`, cm.headers, { reason: 'خراب' })))
    expect(voids.map((v) => v.statusCode).sort()).toEqual([200, 409, 409])
    await expect(holdStock(testDb, p.id, 1)).rejects.toMatchObject({ errorCode: 'OUT_OF_STOCK' })
    const [b] = await testDb.select().from(supplierBatches).where(eq(supplierBatches.packageId, p.id))
    expect([b!.unitsAvailable, b!.unitsReserved]).toEqual([0, 2])
    // A void racing a hold: one wins, the other gets a clean 409, never a 500 or a negative count.
    const race = await setup({ game: { nameEn: 'Race Codes' }, pkg: { fulfillmentType: 'code' }, field: false, approve: true })
    await addBatch(race.cm.headers, race.p.id, race.s.id, { unitsReceived: 2, codes: ['R-0001', 'R-0002'] })
    const [unit] = await testDb.select().from(inventoryUnits).where(eq(inventoryUnits.packageId, race.p.id))
    const [held, voided] = await Promise.allSettled([holdStock(testDb, race.p.id, 2), call('POST', `/api/admin/inventory/units/${unit!.id}/void`, race.cm.headers, { reason: 'x' })])
    const voidStatus = voided.status === 'fulfilled' ? voided.value.statusCode : 0
    if (held.status === 'fulfilled') expect(voidStatus).toBe(409)
    else expect([(held.reason as { errorCode?: string }).errorCode, voidStatus]).toEqual(['OUT_OF_STOCK', 200])
    // Code batches are adjusted through the vault only.
    expect((await call('POST', `/api/admin/inventory/batches/${b!.id}/adjust`, cm.headers, { delta: -1, reason: 'x' })).statusCode).toBe(409)
  })

  it('expired holds go back on sale; live holds stay reserved', async () => {
    const { cm, p, s } = await setup({ approve: true })
    await addBatch(cm.headers, p.id, s.id, { unitsReceived: 5 })
    await holdStock(testDb, p.id, 2, 60)
    await holdStock(testDb, p.id, 1, 3600)
    const stock = async () => (await testDb.select().from(supplierBatches).where(eq(supplierBatches.packageId, p.id))).map((b) => [b.unitsAvailable, b.unitsReserved])
    expect(await stock()).toEqual([[2, 3]])
    expect(await releaseExpiredHolds(testDb, new Date(Date.now() + 120_000))).toBe(1)
    expect(await stock()).toEqual([[4, 1]])
    expect(await releaseExpiredHolds(testDb, new Date(Date.now() + 120_000))).toBe(0)
  })

  it('lists vault rows in pages with totals and per-status counts', async () => {
    const { cm, p, s } = await setup({ pkg: { fulfillmentType: 'code' }, field: false, approve: true })
    const codes = Array.from({ length: 501 }, (_, i) => `PAGE-${String(i).padStart(4, '0')}`)
    const batch = (await addBatch(cm.headers, p.id, s.id, { unitsReceived: 501, codes })).json().batch
    const detail = (await call('GET', `/api/admin/packages/${p.id}`, cm.headers)).json()
    expect(detail).toMatchObject({ unitsTotal: 501, unitCounts: { available: 501 } })
    expect(detail.units).toHaveLength(500)
    const page = (qs: string) => call('GET', `/api/admin/inventory/units?packageId=${p.id}&${qs}`, cm.headers)
    const last = (await page('offset=500')).json()
    expect(last).toMatchObject({ total: 501 })
    expect(last.units).toHaveLength(1)
    expect((await call('POST', `/api/admin/inventory/units/${last.units[0].id}/void`, cm.headers, { reason: 'x' })).statusCode).toBe(200)
    expect((await page('status=void')).json()).toMatchObject({ total: 1, counts: { available: 500, void: 1 } })
    expect((await page(`batchId=${batch.id}&status=available`)).json().total).toBe(500)
    expect((await page('status=nope')).statusCode).toBe(422)
    expect((await page('offset=-1')).statusCode).toBe(422)
  })

  it('stock adjustments are atomic, audited with actor and reason, and bounded', async () => {
    const { cm, p, s } = await setup()
    const batch = (await addBatch(cm.headers, p.id, s.id, { unitsReceived: 3 })).json().batch
    const adj = (delta: number) => call('POST', `/api/admin/inventory/batches/${batch.id}/adjust`, cm.headers, { delta, reason: 'شمارش انبار' })
    const res = await Promise.all(Array.from({ length: 10 }, () => adj(-1)))
    expect(res.filter((r) => r.statusCode === 200)).toHaveLength(3)
    expect(res.filter((r) => r.statusCode === 409)).toHaveLength(7)
    expect((await adj(4)).statusCode).toBe(409) // never above what was received
    expect((await adj(2)).json().batch.unitsAvailable).toBe(2)
    const audits = await testDb.select().from(auditEvents).where(eq(auditEvents.action, 'inventory.adjust'))
    expect(audits).toHaveLength(4)
    expect(audits[0]).toMatchObject({ actorUserId: cm.user.id, metadata: { reason: 'شمارش انبار' } })
  })
})

describe('public browsing: search and pagination', () => {
  it('searches published games with Persian/Arabic folding and paginates', async () => {
    const cm = await loginAs(['catalog_manager'])
    const mk = (nameEn: string, nameFa: string, status = 'published', cats = ['mobile-games']) =>
      call('POST', '/api/admin/products', cm.headers, { ...GAME, nameEn, nameFa, status, categories: cats })
    await mk('PUBG Mobile', 'پابجی موبایل')
    await mk('Free Fire', 'فری فایر')
    await mk('Clash Royale', 'کلش رویال', 'published', ['gift-cards'])
    await mk('Secret Draft', 'پیش‌نویس', 'draft')
    const names = async (qs: string) => (await call('GET', `/api/games?${qs}`)).json().games.map((x: { nameEn: string }) => x.nameEn)
    expect(await names(`q=${encodeURIComponent('پابجي')}`)).toEqual(['PUBG Mobile']) // Arabic yeh
    expect(await names(`q=${encodeURIComponent('كلش')}`)).toEqual(['Clash Royale']) // Arabic kaf
    expect(await names('q=pubg')).toEqual(['PUBG Mobile'])
    expect(await names('q=%25')).toEqual([]) // LIKE wildcards are literal
    expect(await names('q=draft')).toEqual([])
    expect(await names('category=gift-cards')).toEqual(['Clash Royale'])
    const page1 = (await call('GET', '/api/games?pageSize=2&page=1')).json()
    const page2 = (await call('GET', '/api/games?pageSize=2&page=2')).json()
    expect(page1).toMatchObject({ total: 3, page: 1, pageSize: 2 })
    expect([...page1.games, ...page2.games].map((x: { nameEn: string }) => x.nameEn)).toEqual(['Clash Royale', 'Free Fire', 'PUBG Mobile'])
    expect((await call('GET', '/api/games?pageSize=500')).statusCode).toBe(422)
    const cats = (await call('GET', '/api/categories')).json().categories
    expect(cats).toEqual([
      { slug: 'mobile-games', titleFa: 'بازی موبایل', gameCount: 2 },
      { slug: 'gift-cards', titleFa: 'گیفت‌کارت', gameCount: 1 },
    ])
  })
})

describe('demo seed', () => {
  it('adds fictional browse-only games once; nothing in it can be bought', async () => {
    expect(await seedDemo(testDb)).toBe(4)
    expect(await testDb.select().from(categories)).toHaveLength(4)
    expect(await seedDemo(testDb)).toBe(0)
    const list = (await call('GET', '/api/games')).json()
    expect(list.total).toBe(4)
    for (const g of list.games) {
      expect(g.isDemo).toBe(true)
      const pkgs = (await call('GET', `/api/games/${g.slug}`)).json().game.packages
      expect(pkgs.length).toBeGreaterThan(0)
      for (const p of pkgs) expect(p).toMatchObject({ purchasable: false })
    }
  })
})

describe('permission boundaries', () => {
  it('privileged catalog and inventory endpoints deny anonymous, customers, other staff and pre-MFA sessions', async () => {
    const { p, reviewId } = await setup({ approve: true })
    const targets: [string, string, unknown?][] = [
      ['GET', '/api/admin/products'],
      ['POST', '/api/admin/products', GAME],
      ['PATCH', `/api/admin/packages/${p.id}`, { listed: true }],
      ['GET', `/api/admin/packages/${p.id}`],
      ['GET', '/api/admin/suppliers'],
      ['POST', '/api/admin/suppliers', SUPPLIER],
      ['GET', `/api/admin/packages/${p.id}/reviews`],
      ['POST', `/api/admin/reviews/${reviewId}/decision`, { decision: 'revoked' }],
      ['GET', `/api/admin/inventory/batches?packageId=${p.id}`],
      ['GET', `/api/admin/inventory/units?packageId=${p.id}`],
      ['POST', '/api/admin/inventory/batches', {}],
    ]
    const who = {
      anonymous: { headers: {}, status: 401 },
      customer: { headers: (await loginAs(['customer'])).headers, status: 403 },
      support: { headers: (await loginAs(['support_agent'])).headers, status: 403 },
      pricing: { headers: (await loginAs(['pricing_manager'])).headers, status: 403 },
      noMfa: { headers: (await loginAs(['catalog_manager'], { mfa: false })).headers, status: 403 },
    }
    for (const [name, w] of Object.entries(who))
      for (const [m, url, body] of targets) expect((await call(m as 'GET', url, w.headers as H, body)).statusCode, `${name} ${m} ${url}`).toBe(w.status)
  })
})
