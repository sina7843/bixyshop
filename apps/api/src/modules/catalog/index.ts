// BIXY-02: public catalog (PRD §3, §11) and admin catalog, suppliers, compliance reviews and inventory (§7, §9, §18.4).
// Admin routes need staff + MFA + `edit` (catalog manager); review decisions need `settings` and a second person.
import type { FastifyInstance, FastifyRequest } from 'fastify'
import { and, asc, count, desc, eq, inArray, ne, sql } from 'drizzle-orm'
import {
  batchCreateBody,
  checkOrderFields,
  fieldBody,
  fieldOrderBody,
  fieldsCheckBody,
  fieldsForPackage,
  foldSearch,
  gameCreateBody,
  gameUpdateBody,
  gamesQuery,
  packageCreateBody,
  packageUpdateBody,
  reviewCreateBody,
  reviewDecisionBody,
  slugify,
  stockAdjustBody,
  supplierBody,
  supplierUpdateBody,
  unitVoidBody,
  unitsQuery,
  type GateReason,
  type OrderFieldDef,
  type PublicGame,
  type PublicPackage,
} from '@bixyshop/shared'
import type { DbLike } from '../../db/client'
import { categories, games, orderFields, packages, policyReviews, supplierBatches, suppliers } from '../../db/schema'
import { AppError } from '../../core/errors'
import { writeAudit } from '../../core/audit'
import { enforceRateLimit } from '../../core/rate-limit'
import { requirePermission } from '../../core/auth-hooks'
import { availabilityOf, complianceOf, gateReasons, hasPlayerField, loadGateFacts } from './gate'
import { saleOpen } from '../ops/service'
import { adjustBatch, batchDto, batchesOf, createBatch, unitsOf, voidUnit } from './inventory'
import { repriceIfCostBased, repricePackages, syncLegacyRule } from '../pricing/service'

/** V-01 package price fields: changing any of them writes the package rule they imply (BIXY-03 engine). */
const RULE_KEYS = ['priceMode', 'priceIrr', 'dollarName', 'profitPercentBp', 'profitFixedIrr'] as const
const str = (v: unknown) => (v == null ? '' : String(v))
const canPrice = (req: FastifyRequest) => req.session!.user.permissions.includes('rates')

type Game = typeof games.$inferSelect
type Pkg = typeof packages.$inferSelect
type Field = typeof orderFields.$inferSelect

const uuidParam = (v: unknown) => {
  const s = String(v ?? '')
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s)) throw new AppError('NOT_FOUND')
  return s
}
const invalid = (path: string, message: string) => new AppError('VALIDATION_FAILED', { details: [{ path, code: 'custom', message }] })
const isUniqueViolation = (e: unknown) => {
  const x = e as { code?: string; cause?: { code?: string } }
  return x?.code === '23505' || x?.cause?.code === '23505'
}
/** PATCH: zod fills defaults for absent keys; keep only the keys the client sent. */
const sentOnly = <T extends object>(parsed: T, raw: unknown): Partial<T> =>
  Object.fromEntries(Object.entries(parsed).filter(([k]) => raw && typeof raw === 'object' && k in raw)) as Partial<T>
const actor = (req: FastifyRequest) => ({ actorUserId: req.session!.user.id, ipHash: req.ipHash })
const searchTextOf = (g: { nameFa: string; nameEn: string; slug: string }) => foldSearch(`${g.nameFa} ${g.nameEn} ${g.slug}`)

const fieldDef = (f: Field): OrderFieldDef => ({
  key: f.key,
  label: f.label,
  type: f.type,
  required: f.required,
  help: f.help,
  minLength: f.minLength,
  maxLength: f.maxLength,
  options: f.options,
  packageIds: f.packageIds,
})

const publicGame = (g: Game): PublicGame => ({
  id: g.id,
  slug: g.slug,
  nameFa: g.nameFa,
  nameEn: g.nameEn,
  publisher: g.publisher,
  unitName: g.unitName,
  categories: g.categories,
  platforms: g.platforms as PublicGame['platforms'],
  regions: g.regions as PublicGame['regions'],
  // Publisher art only with a recorded artwork permission (PRD §3.2); otherwise the store's placeholder.
  image: g.artworkPermissionRef ? g.image : null,
  isDemo: g.isDemo,
})

/** Gate + stock facts for packages of the given games. */
async function evaluate(db: DbLike, checkoutOpen: boolean, gameRows: Game[], pkgRows: Pkg[], now = new Date()) {
  const facts = await loadGateFacts(db, pkgRows)
  const byGame = new Map(gameRows.map((g) => [g.id, g]))
  return pkgRows.map((p) => {
    const game = byGame.get(p.gameId)!
    const gameFields = facts.fields.get(p.gameId) ?? []
    const stock = facts.stock.get(p.id) ?? 0
    const reasons = gateReasons({
      game,
      pkg: p,
      review: facts.reviews.get(p.id) ?? null,
      hasPlayerField: hasPlayerField(gameFields, p.id),
      pricePaused: !!p.fxSeriesId && facts.pausedSeries.has(p.fxSeriesId),
      stock,
      checkoutOpen,
      now,
    })
    return { p, game, stock, reasons, compliance: complianceOf(reasons), review: facts.reviews.get(p.id) ?? null, fields: gameFields }
  })
}
type Evaluated = Awaited<ReturnType<typeof evaluate>>[number]

const PUBLIC_REASONS: GateReason[] = ['DEMO', 'SALE_OFF', 'NO_PRICE', 'PRICE_PAUSED', 'OUT_OF_STOCK', 'CHECKOUT_CLOSED']

/** Visible in the store: published game, and either a demo (browse-only) or a listed package that passes compliance. */
const isPublic = (e: Evaluated) => e.game.status === 'published' && (e.game.isDemo || (e.p.listed && !e.compliance.length))

const publicPackage = (e: Evaluated): PublicPackage => ({
  id: e.p.id,
  label: e.p.label,
  unitName: e.p.unitName ?? e.game.unitName,
  platform: e.p.platform as PublicPackage['platform'],
  region: e.p.region as PublicPackage['region'],
  fulfillmentType: e.p.fulfillmentType,
  etaMinutes: e.p.etaMinutes,
  regionLocked: e.p.regionLocked,
  restrictions: e.p.restrictions,
  priceIrr: e.p.priceIrr?.toString() ?? null,
  tag: e.p.tag,
  note: e.p.note,
  availability: availabilityOf(e.stock, e.p.lowStockThreshold),
  purchasable: e.reasons.length === 0,
  reasons: e.reasons.filter((r) => PUBLIC_REASONS.includes(r)),
  fields: fieldsForPackage(e.fields.map(fieldDef), e.p.id, e.p.fulfillmentType),
})

const adminPackage = (e: Evaluated) => ({
  ...publicPackage(e),
  gameId: e.p.gameId,
  priceMode: e.p.priceMode,
  usdCents: e.p.usdCents?.toString() ?? null,
  dollarName: e.p.dollarName,
  profitPercentBp: e.p.profitPercentBp,
  profitFixedIrr: e.p.profitFixedIrr?.toString() ?? null,
  available: e.p.available,
  listed: e.p.listed,
  sort: e.p.sort,
  stock: e.stock,
  lowStock: e.stock <= e.p.lowStockThreshold,
  lowStockThreshold: e.p.lowStockThreshold,
  reasons: e.reasons,
  complianceReasons: e.compliance,
  approvedReviewId: e.review?.id ?? null,
  // Only this supplier's batches count as stock (the approval binds one supplier).
  approvedSupplierId: e.review?.supplierId ?? null,
  reviewDueAt: e.review?.reviewDueAt.toISOString() ?? null,
})

const adminGame = (g: Game) => ({ ...publicGame(g), image: g.image, artworkPermissionRef: g.artworkPermissionRef, status: g.status, deliveryNote: g.deliveryNote, about: g.about, updatedAt: g.updatedAt.toISOString() })

const adminField = (f: Field) => ({ id: f.id, ...fieldDef(f), sort: f.sort })

const reviewDto = (r: typeof policyReviews.$inferSelect) => ({
  ...r,
  reviewDueAt: r.reviewDueAt.toISOString(),
  submittedAt: r.submittedAt.toISOString(),
  decidedAt: r.decidedAt?.toISOString() ?? null,
})

async function getGame(db: DbLike, id: string) {
  const [g] = await db.select().from(games).where(eq(games.id, id))
  if (!g) throw new AppError('NOT_FOUND')
  return g
}
async function getPackage(db: DbLike, id: string) {
  const [row] = await db.select({ p: packages, g: games }).from(packages).innerJoin(games, eq(games.id, packages.gameId)).where(eq(packages.id, id))
  if (!row) throw new AppError('NOT_FOUND')
  return row
}
async function checkCategories(db: DbLike, slugs: string[] | undefined) {
  if (!slugs?.length) return
  const found = await db.select({ slug: categories.slug }).from(categories).where(inArray(categories.slug, slugs))
  if (found.length !== slugs.length) throw invalid('categories', 'unknown category')
}
/** A package's platform and region must be ones its game supports (PRD §3.2). */
function checkPackageFits(g: Game, p: { platform?: string; region?: string }) {
  if (p.platform && !g.platforms.includes(p.platform)) throw invalid('platform', 'platform not supported by the game')
  if (p.region && !g.regions.includes(p.region)) throw invalid('region', 'region not supported by the game')
}
function checkPrice(p: { priceMode?: string; priceIrr?: string | null; usdCents?: string | null }) {
  if (p.priceMode === 'usd' && p.priceIrr) throw invalid('priceIrr', 'a USD-priced package gets its price from its dollar rate')
  if (p.priceMode === 'fixed' && p.usdCents) throw invalid('usdCents', 'a fixed-price package has no USD price')
  // The UI enters toman; an IRR price must be a whole toman (1 toman = 10 IRR).
  if (p.priceIrr && BigInt(p.priceIrr) % 10n !== 0n) throw invalid('priceIrr', 'IRR price must be a whole toman (multiple of 10)')
}
const big = (v: string | null | undefined) => (v == null ? v : BigInt(v))

export async function catalogRoutes(app: FastifyInstance): Promise<void> {
  // BIXY-07: the env gate and the emergency sale pause.
  const checkoutOpen = () => saleOpen(app.db, app.config)

  // ---- public -------------------------------------------------------------------------------------------

  app.get('/api/categories', async () => {
    const rows = await app.db
      .select({ slug: categories.slug, titleFa: categories.titleFa, gameCount: sql<number>`(select count(*)::int from games g where g.status = 'published' and categories.slug = any(g.categories))` })
      .from(categories)
      .orderBy(asc(categories.sort))
    return { categories: rows }
  })

  app.get('/api/games', async (req) => {
    const q = gamesQuery.parse(req.query)
    const conds = [eq(games.status, 'published')]
    const term = q.q ? foldSearch(q.q).replace(/[\\%_]/g, (c) => `\\${c}`) : ''
    if (term) conds.push(sql`${games.searchText} like ${`%${term}%`}`)
    if (q.category) conds.push(sql`${q.category} = any(${games.categories})`)
    if (q.platform) conds.push(sql`${q.platform} = any(${games.platforms})`)
    const where = and(...conds)
    const [rows, [total]] = await Promise.all([
      app.db.select().from(games).where(where).orderBy(asc(games.nameEn), asc(games.id)).limit(q.pageSize).offset((q.page - 1) * q.pageSize),
      app.db.select({ n: count() }).from(games).where(where),
    ])
    return { games: rows.map(publicGame), page: q.page, pageSize: q.pageSize, total: total!.n }
  })

  app.get<{ Params: { slug: string } }>('/api/games/:slug', async (req) => {
    const [g] = await app.db.select().from(games).where(and(eq(games.slug, req.params.slug.toLowerCase()), eq(games.status, 'published')))
    if (!g) throw new AppError('NOT_FOUND')
    const pkgs = await app.db.select().from(packages).where(eq(packages.gameId, g.id)).orderBy(asc(packages.sort), asc(packages.createdAt))
    const evald = (await evaluate(app.db, await checkoutOpen(), [g], pkgs)).filter(isPublic)
    return { game: { ...publicGame(g), deliveryNote: g.deliveryNote, about: g.about, packages: evald.map(publicPackage) } }
  })

  // Format check of the customer's identifiers for one package (PRD §3.2). Nothing is stored or logged.
  app.post<{ Params: { id: string } }>('/api/packages/:id/fields/check', async (req) => {
    await enforceRateLimit(app.db, `fields:ip:${req.ipHash}`, { limit: 60, windowSeconds: 60 })
    const { values } = fieldsCheckBody.parse(req.body)
    const { p, g } = await getPackage(app.db, uuidParam(req.params.id))
    const [e] = await evaluate(app.db, await checkoutOpen(), [g], [p])
    if (!e || !isPublic(e)) throw new AppError('NOT_FOUND')
    const r = checkOrderFields(e.fields.map(fieldDef), p.id, p.fulfillmentType, values)
    if (r.issues.length) throw new AppError('FIELDS_INVALID', { details: r.issues })
    return { ok: true }
  })

  // ---- admin: games, packages, fields ------------------------------------------------------------------

  const edit = { preHandler: requirePermission('edit') }

  app.get('/api/admin/products', edit, async () => {
    const rows = await app.db
      .select({ g: games, packageCount: sql<number>`(select count(*)::int from packages p where p.game_id = games.id)` })
      .from(games)
      .orderBy(asc(games.nameEn))
    return { games: rows.map((r) => ({ ...adminGame(r.g), packageCount: r.packageCount })) }
  })

  app.post('/api/admin/products', edit, async (req, reply) => {
    const b = gameCreateBody.parse(req.body)
    const slug = b.slug ?? slugify(b.nameEn)
    if (!slug) throw invalid('nameEn', 'needs Latin letters for the page address')
    await checkCategories(app.db, b.categories)
    try {
      const g = await app.db.transaction(async (tx) => {
        const [g] = await tx
          .insert(games)
          .values({ ...b, slug, publisher: b.publisher ?? null, deliveryNote: b.deliveryNote ?? null, about: b.about ?? null, artworkPermissionRef: b.artworkPermissionRef ?? null, searchText: searchTextOf({ ...b, slug }), createdBy: req.session!.user.id })
          .returning()
        await writeAudit(tx, { ...actor(req), action: 'catalog.game.create', targetType: 'game', targetId: g!.id, metadata: { slug, status: g!.status } })
        return g!
      })
      return reply.status(201).send({ game: adminGame(g) })
    } catch (e) {
      if (isUniqueViolation(e)) throw new AppError('CONFLICT', { details: { reason: 'SLUG_TAKEN' } })
      throw e
    }
  })

  app.get<{ Params: { gameId: string } }>('/api/admin/products/:gameId', edit, async (req) => {
    const g = await getGame(app.db, uuidParam(req.params.gameId))
    const pkgs = await app.db.select().from(packages).where(eq(packages.gameId, g.id)).orderBy(asc(packages.sort), asc(packages.createdAt))
    const evald = await evaluate(app.db, await checkoutOpen(), [g], pkgs)
    const fields = await app.db.select().from(orderFields).where(eq(orderFields.gameId, g.id)).orderBy(asc(orderFields.sort), asc(orderFields.key))
    return { game: adminGame(g), packages: evald.map(adminPackage), fields: fields.map(adminField) }
  })

  app.patch<{ Params: { gameId: string } }>('/api/admin/products/:gameId', edit, async (req) => {
    const g = await getGame(app.db, uuidParam(req.params.gameId))
    const b = sentOnly(gameUpdateBody.parse(req.body), req.body)
    await checkCategories(app.db, b.categories)
    const next = { ...g, ...b }
    // A game must keep supporting the platforms and regions of its packages.
    if (b.platforms || b.regions) {
      const used = await app.db.select({ platform: packages.platform, region: packages.region }).from(packages).where(eq(packages.gameId, g.id))
      for (const u of used) checkPackageFits(next as Game, u)
    }
    try {
      const updated = await app.db.transaction(async (tx) => {
        const [row] = await tx
          .update(games)
          .set({ ...b, searchText: searchTextOf(next), updatedAt: new Date() })
          .where(eq(games.id, g.id))
          .returning()
        await writeAudit(tx, { ...actor(req), action: 'catalog.game.update', targetType: 'game', targetId: g.id, metadata: { changed: Object.keys(b) } })
        return row!
      })
      return { game: adminGame(updated) }
    } catch (e) {
      if (isUniqueViolation(e)) throw new AppError('CONFLICT', { details: { reason: 'SLUG_TAKEN' } })
      throw e
    }
  })

  app.post<{ Params: { gameId: string } }>('/api/admin/products/:gameId/packages', edit, async (req, reply) => {
    const g = await getGame(app.db, uuidParam(req.params.gameId))
    const b = packageCreateBody.parse(req.body)
    checkPackageFits(g, b)
    checkPrice(b)
    const p = await app.db.transaction(async (tx) => {
      const [p] = await tx
        .insert(packages)
        .values({
          ...b,
          gameId: g.id,
          unitName: b.unitName ?? null,
          restrictions: b.restrictions ?? null,
          note: b.note ?? null,
          dollarName: b.dollarName ?? null,
          priceIrr: null, // written by the pricing engine only
          usdCents: big(b.usdCents) ?? null,
          profitFixedIrr: big(b.profitFixedIrr) ?? null,
          profitPercentBp: b.profitPercentBp ?? null,
        })
        .returning()
      await writeAudit(tx, { ...actor(req), action: 'catalog.package.create', targetType: 'package', targetId: p!.id, metadata: { gameId: g.id, fulfillmentType: b.fulfillmentType, region: b.region, priceIrr: b.priceIrr ?? null } })
      if (b.priceIrr || b.dollarName) {
        await syncLegacyRule(tx, p!.id, { userId: req.session!.user.id, canPrice: canPrice(req) }, big(b.priceIrr) ?? null)
        return (await tx.select().from(packages).where(eq(packages.id, p!.id)))[0]!
      }
      return p!
    })
    const [e] = await evaluate(app.db, await checkoutOpen(), [g], [p])
    return reply.status(201).send({ package: adminPackage(e!) })
  })

  /** One package with everything its compliance and stock page needs (codes never included). */
  app.get<{ Params: { id: string } }>('/api/admin/packages/:id', edit, async (req) => {
    const { p, g } = await getPackage(app.db, uuidParam(req.params.id))
    const [[e], reviews, batches, units] = await Promise.all([
      evaluate(app.db, await checkoutOpen(), [g], [p]),
      app.db.select().from(policyReviews).where(eq(policyReviews.packageId, p.id)).orderBy(desc(policyReviews.submittedAt)),
      batchesOf(app.db, [p.id]),
      unitsOf(app.db, p.id),
    ])
    return {
      game: adminGame(g),
      package: adminPackage(e!),
      reviews: reviews.map(reviewDto),
      batches: batches.map((r) => batchDto({ ...r.b, supplierName: r.supplierName })),
      units: units.units,
      unitsTotal: units.total,
      unitCounts: units.counts,
    }
  })

  app.patch<{ Params: { id: string } }>('/api/admin/packages/:id', edit, async (req) => {
    const { p, g } = await getPackage(app.db, uuidParam(req.params.id))
    const b = sentOnly(packageUpdateBody.parse(req.body), req.body)
    checkPackageFits(g, b)
    // The stored priceIrr is always the engine's output (any rule), so only a priceIrr the client sends is checked.
    checkPrice({ priceMode: p.priceMode, usdCents: p.usdCents?.toString() ?? null, ...b })
    const updated = await app.db.transaction(async (tx) => {
      // Lock the package so a concurrent edit can't slip a change past the gate check below.
      await tx.select({ id: packages.id }).from(packages).where(eq(packages.id, p.id)).for('update')
      const { priceIrr, usdCents, profitFixedIrr, ...rest } = b
      // priceIrr is never written here: it is the engine's output, and only a changed value is a new price rule.
      const set = {
        ...rest,
        ...(usdCents !== undefined ? { usdCents: big(usdCents) } : {}),
        ...(profitFixedIrr !== undefined ? { profitFixedIrr: big(profitFixedIrr) } : {}),
        updatedAt: new Date(),
      }
      let [row] = await tx.update(packages).set(set).where(eq(packages.id, p.id)).returning()
      // Only fields of the (new) mode count: «ثابت» is its price, «از دلار» its dollar and profit.
      const mode = b.priceMode ?? p.priceMode
      const ruleChanged = RULE_KEYS.some((k) => k in b && (k === 'priceMode' || (k === 'priceIrr') === (mode === 'fixed')) && str(b[k]) !== str(p[k]))
      if (ruleChanged) {
        const fixedIrr = priceIrr !== undefined ? big(priceIrr) ?? null : p.priceMode === 'fixed' ? p.priceIrr : null
        await syncLegacyRule(tx, p.id, { userId: req.session!.user.id, canPrice: canPrice(req) }, fixedIrr)
      } else if (usdCents !== undefined && str(usdCents) !== str(p.usdCents)) await repricePackages(tx, [p.id], { kind: 'package', actorUserId: req.session!.user.id })
      if (ruleChanged || usdCents !== undefined) [row] = await tx.select().from(packages).where(eq(packages.id, p.id))
      if (b.listed) {
        // Listing gate (PRD §13.14): refused until a complete, current, matching approval exists.
        const [e] = await evaluate(tx, await checkoutOpen(), [g], [row!])
        if (e!.compliance.length) throw new AppError('APPROVAL_REQUIRED', { details: { reasons: e!.compliance } })
      }
      await writeAudit(tx, { ...actor(req), action: 'catalog.package.update', targetType: 'package', targetId: p.id, metadata: { changed: Object.keys(b), listed: row!.listed, priceIrr: row!.priceIrr?.toString() ?? null } })
      return row!
    })
    const [e] = await evaluate(app.db, await checkoutOpen(), [g], [updated])
    return { package: adminPackage(e!) }
  })

  async function checkFieldScope(db: DbLike, gameId: string, ids: string[] | null | undefined) {
    if (!ids?.length) return
    const rows = await db.select({ id: packages.id }).from(packages).where(and(eq(packages.gameId, gameId), inArray(packages.id, ids)))
    if (rows.length !== ids.length) throw invalid('packageIds', 'package of another game')
  }
  function checkFieldShape(f: { type?: string; options?: string[]; minLength?: number | null; maxLength?: number | null }) {
    // V-04 «رمز»: never collected or stored until PRD-01 changes IMPLEMENTATION_DECISIONS line 22.
    if (f.type === 'secret') throw new AppError('FIELD_TYPE_BLOCKED')
    if (f.type === 'choice' && !f.options?.length) throw invalid('options', 'a choice field needs options')
    if (f.type && f.type !== 'choice' && f.options?.length) throw invalid('options', 'only choice fields have options')
    if (f.minLength && f.maxLength && f.minLength > f.maxLength) throw invalid('minLength', 'minLength > maxLength')
  }

  app.post<{ Params: { gameId: string } }>('/api/admin/products/:gameId/fields', edit, async (req, reply) => {
    const g = await getGame(app.db, uuidParam(req.params.gameId))
    const b = fieldBody.parse(req.body)
    checkFieldShape(b)
    await checkFieldScope(app.db, g.id, b.packageIds)
    try {
      const f = await app.db.transaction(async (tx) => {
        const [{ n }] = (await tx.select({ n: count() }).from(orderFields).where(eq(orderFields.gameId, g.id))) as [{ n: number }]
        if (n >= 20) throw invalid('fields', 'at most 20 fields per game')
        const [f] = await tx
          .insert(orderFields)
          .values({ ...b, type: b.type as Field['type'], key: b.key ?? `field_${n + 1}_${Date.now().toString(36)}`, gameId: g.id, help: b.help ?? null, minLength: b.minLength ?? null, maxLength: b.maxLength ?? null, sort: n })
          .returning()
        await writeAudit(tx, { ...actor(req), action: 'catalog.field.create', targetType: 'order_field', targetId: f!.id, metadata: { gameId: g.id, type: b.type, required: b.required } })
        return f!
      })
      return reply.status(201).send({ field: adminField(f) })
    } catch (e) {
      if (isUniqueViolation(e)) throw new AppError('CONFLICT', { details: { reason: 'KEY_TAKEN' } })
      throw e
    }
  })

  app.patch<{ Params: { id: string } }>('/api/admin/fields/:id', edit, async (req) => {
    const id = uuidParam(req.params.id)
    const [f] = await app.db.select().from(orderFields).where(eq(orderFields.id, id))
    if (!f) throw new AppError('NOT_FOUND')
    const b = sentOnly(fieldBody.omit({ key: true }).parse(req.body), req.body)
    checkFieldShape({ ...f, ...b })
    await checkFieldScope(app.db, f.gameId, b.packageIds)
    const row = await app.db.transaction(async (tx) => {
      const [row] = await tx.update(orderFields).set({ ...b, type: (b.type ?? f.type) as Field['type'] }).where(eq(orderFields.id, id)).returning()
      await writeAudit(tx, { ...actor(req), action: 'catalog.field.update', targetType: 'order_field', targetId: id, metadata: { changed: Object.keys(b) } })
      return row!
    })
    return { field: adminField(row) }
  })

  // Past orders keep their own copy of the values (BIXY-05), so deleting the definition is safe.
  app.delete<{ Params: { id: string } }>('/api/admin/fields/:id', edit, async (req) => {
    const id = uuidParam(req.params.id)
    await app.db.transaction(async (tx) => {
      const [row] = await tx.delete(orderFields).where(eq(orderFields.id, id)).returning({ gameId: orderFields.gameId })
      if (!row) throw new AppError('NOT_FOUND')
      await writeAudit(tx, { ...actor(req), action: 'catalog.field.delete', targetType: 'order_field', targetId: id, metadata: { gameId: row.gameId } })
    })
    return { ok: true }
  })

  app.put<{ Params: { gameId: string } }>('/api/admin/products/:gameId/field-order', edit, async (req) => {
    const g = await getGame(app.db, uuidParam(req.params.gameId))
    const { fieldIds } = fieldOrderBody.parse(req.body)
    await app.db.transaction(async (tx) => {
      const rows = await tx.select({ id: orderFields.id }).from(orderFields).where(eq(orderFields.gameId, g.id))
      if (rows.length !== fieldIds.length || !rows.every((r) => fieldIds.includes(r.id))) throw invalid('fieldIds', 'must list every field of the game once')
      for (const [i, id] of fieldIds.entries()) await tx.update(orderFields).set({ sort: i }).where(eq(orderFields.id, id))
      await writeAudit(tx, { ...actor(req), action: 'catalog.field.reorder', targetType: 'game', targetId: g.id })
    })
    return { ok: true }
  })

  // ---- admin: suppliers ----------------------------------------------------------------------------

  app.get('/api/admin/suppliers', edit, async () => ({ suppliers: await app.db.select().from(suppliers).orderBy(asc(suppliers.name)) }))

  app.post('/api/admin/suppliers', edit, async (req, reply) => {
    const b = supplierBody.parse(req.body)
    try {
      const s = await app.db.transaction(async (tx) => {
        const [s] = await tx.insert(suppliers).values({ ...b, contactRef: b.contactRef ?? null, createdBy: req.session!.user.id }).returning()
        await writeAudit(tx, { ...actor(req), action: 'supplier.create', targetType: 'supplier', targetId: s!.id, metadata: { kind: b.kind, status: b.status } })
        return s!
      })
      return reply.status(201).send({ supplier: s })
    } catch (e) {
      if (isUniqueViolation(e)) throw new AppError('CONFLICT', { details: { reason: 'NAME_TAKEN' } })
      throw e
    }
  })

  app.patch<{ Params: { id: string } }>('/api/admin/suppliers/:id', edit, async (req) => {
    const id = uuidParam(req.params.id)
    const b = sentOnly(supplierUpdateBody.parse(req.body), req.body)
    const s = await app.db.transaction(async (tx) => {
      const [s] = await tx.update(suppliers).set({ ...b, updatedAt: new Date() }).where(eq(suppliers.id, id)).returning()
      if (!s) throw new AppError('NOT_FOUND')
      await writeAudit(tx, { ...actor(req), action: 'supplier.update', targetType: 'supplier', targetId: id, metadata: { changed: Object.keys(b), status: s.status } })
      return s
    })
    return { supplier: s }
  })

  // ---- admin: compliance reviews (PRD §18.4) --------------------------------------------------------

  app.get<{ Params: { id: string } }>('/api/admin/packages/:id/reviews', edit, async (req) => {
    const id = uuidParam(req.params.id)
    const rows = await app.db.select().from(policyReviews).where(eq(policyReviews.packageId, id)).orderBy(desc(policyReviews.submittedAt))
    return { reviews: rows.map(reviewDto) }
  })

  app.post<{ Params: { id: string } }>('/api/admin/packages/:id/reviews', edit, async (req, reply) => {
    const { p } = await getPackage(app.db, uuidParam(req.params.id))
    const b = reviewCreateBody.parse(req.body)
    const [s] = await app.db.select().from(suppliers).where(eq(suppliers.id, b.supplierId))
    if (!s) throw invalid('supplierId', 'unknown supplier')
    if (s.status !== 'active') throw new AppError('CONFLICT', { details: { reason: 'SUPPLIER_SUSPENDED' } })
    if (b.reviewDueAt <= new Date()) throw invalid('reviewDueAt', 'the next review date must be in the future')
    if (b.fulfillmentType !== p.fulfillmentType) throw invalid('fulfillmentType', 'review must cover the package fulfillment method')
    if (!b.regions.includes(p.region as never)) throw invalid('regions', 'review must cover the package region')
    if (!b.platforms.includes(p.platform as never)) throw invalid('platforms', 'review must cover the package platform')
    const r = await app.db.transaction(async (tx) => {
      const [r] = await tx
        .insert(policyReviews)
        .values({ ...b, packageId: p.id, pspRef: b.pspRef ?? null, restrictions: b.restrictions ?? null, submittedBy: req.session!.user.id })
        .returning()
      await writeAudit(tx, { ...actor(req), action: 'catalog.review.submit', targetType: 'policy_review', targetId: r!.id, metadata: { packageId: p.id, supplierId: s.id, pspCategoryAccepted: b.pspCategoryAccepted } })
      return r!
    })
    return reply.status(201).send({ review: reviewDto(r) })
  })

  app.post<{ Params: { id: string } }>('/api/admin/reviews/:id/decision', { preHandler: requirePermission('settings') }, async (req) => {
    const id = uuidParam(req.params.id)
    const b = reviewDecisionBody.parse(req.body)
    const me = req.session!.user.id
    const r = await app.db.transaction(async (tx) => {
      const [cur] = await tx.select().from(policyReviews).where(eq(policyReviews.id, id)).for('update')
      if (!cur) throw new AppError('NOT_FOUND')
      // Separation of duties (PRD RBAC-01): the person who documented the evidence does not approve it.
      if (b.decision !== 'revoked' && cur.submittedBy === me) throw new AppError('SEPARATION_OF_DUTIES')
      const from = b.decision === 'revoked' ? 'approved' : 'pending'
      if (cur.status !== from) throw new AppError('CONFLICT', { details: { reason: 'STATUS', status: cur.status } })
      if (b.decision === 'approved' && cur.reviewDueAt <= new Date()) throw invalid('reviewDueAt', 'review date has passed; submit a new review')
      const now = new Date()
      if (b.decision === 'approved') {
        // One current approval per package: the package lock serialises approvers, older approvals are superseded,
        // so revoking this one later never silently brings older evidence (other scope or supplier) back.
        await tx.select({ id: packages.id }).from(packages).where(eq(packages.id, cur.packageId)).for('update')
        const old = await tx
          .update(policyReviews)
          .set({ status: 'revoked', decidedBy: me, decidedAt: now, decisionNote: `superseded by ${id}` })
          .where(and(eq(policyReviews.packageId, cur.packageId), eq(policyReviews.status, 'approved'), ne(policyReviews.id, id)))
          .returning({ id: policyReviews.id })
        for (const o of old) await writeAudit(tx, { ...actor(req), action: 'catalog.review.superseded', targetType: 'policy_review', targetId: o.id, metadata: { packageId: cur.packageId, supersededBy: id } })
      }
      const [r] = await tx
        .update(policyReviews)
        .set({ status: b.decision, decidedBy: me, decidedAt: now, decisionNote: b.note ?? null })
        .where(and(eq(policyReviews.id, id), eq(policyReviews.status, from)))
        .returning()
      await writeAudit(tx, { ...actor(req), action: `catalog.review.${b.decision}`, targetType: 'policy_review', targetId: id, metadata: { packageId: cur.packageId } })
      // The approved supplier sets the BULK_COST basis (its batches only).
      if (b.decision !== 'rejected') await repriceIfCostBased(tx, cur.packageId, me)
      return r!
    })
    return { review: reviewDto(r) }
  })

  // ---- admin: batches and stock ---------------------------------------------------------------------

  app.get<{ Querystring: { packageId?: string } }>('/api/admin/inventory/batches', edit, async (req) => {
    const rows = await batchesOf(app.db, [uuidParam(req.query.packageId)])
    return { batches: rows.map((r) => batchDto({ ...r.b, supplierName: r.supplierName })) }
  })

  // A code import can be a few thousand lines: 2 MB here instead of the global 64 KB.
  app.post('/api/admin/inventory/batches', { ...edit, bodyLimit: 2 * 1024 * 1024 }, async (req, reply) => {
    const b = batchCreateBody.parse(req.body)
    const batch = await app.db.transaction(async (tx) => {
      const batch = await createBatch(tx, app.config, req.session!.user.id, b)
      // Codes never enter the audit trail or logs: the count only.
      await writeAudit(tx, {
      ...actor(req),
      action: 'inventory.batch.create',
      targetType: 'supplier_batch',
      targetId: batch.id,
      metadata: { packageId: b.packageId, supplierId: b.supplierId, currency: b.currency, amountPaid: b.amountPaid, fees: b.fees, unitsReceived: b.unitsReceived, codeCount: b.codes?.length ?? 0 },
      })
      await repriceIfCostBased(tx, b.packageId, req.session!.user.id)
      return batch
    })
    return reply.status(201).send({ batch: batchDto(batch) })
  })

  app.post<{ Params: { id: string } }>('/api/admin/inventory/batches/:id/adjust', edit, async (req) => {
    const id = uuidParam(req.params.id)
    const b = stockAdjustBody.parse(req.body)
    const row = await app.db.transaction(async (tx) => {
      const row = await adjustBatch(tx, id, b.delta)
      await writeAudit(tx, { ...actor(req), action: 'inventory.adjust', targetType: 'supplier_batch', targetId: id, metadata: { delta: b.delta, reason: b.reason, unitsAvailable: row.unitsAvailable } })
      // The BULK_COST basis is the batches that still hold units: it moves when this one empties or refills.
      const onHand = row.unitsAvailable + row.unitsReserved
      if (onHand === 0 || onHand === b.delta) await repriceIfCostBased(tx, row.packageId, req.session!.user.id)
      return row
    })
    return { batch: batchDto(row) }
  })

  app.get('/api/admin/inventory/units', edit, async (req) => {
    const { packageId, ...q } = unitsQuery.parse(req.query)
    const r = await unitsOf(app.db, packageId, q)
    return { units: r.units, total: r.total, counts: r.counts }
  })

  app.post<{ Params: { id: string } }>('/api/admin/inventory/units/:id/void', edit, async (req) => {
    const id = uuidParam(req.params.id)
    const b = unitVoidBody.parse(req.body)
    await app.db.transaction(async (tx) => {
      const u = await voidUnit(tx, id)
      await writeAudit(tx, { ...actor(req), action: 'inventory.unit.void', targetType: 'inventory_unit', targetId: id, metadata: { packageId: u.packageId, reason: b.reason } })
      const [left] = await tx.select({ n: sql<number>`${supplierBatches.unitsAvailable} + ${supplierBatches.unitsReserved}` }).from(supplierBatches).where(eq(supplierBatches.id, u.batchId))
      if (Number(left!.n) === 0) await repriceIfCostBased(tx, u.packageId, req.session!.user.id)
    })
    return { ok: true }
  })
}
