// BIXY-03 checkout quotes (PRD §3.3): a short-lived, signed, immutable price snapshot of intended lines.
// No charge, no order, no stock hold: BIXY-05 reads quotes through loadValidQuote() and must use them unchanged.
import { hkdfSync, randomUUID } from 'node:crypto'
import type { FastifyInstance } from 'fastify'
import { eq, inArray } from 'drizzle-orm'
import { quoteBody, type QuoteDto, type QuoteLineDto } from '@bixyshop/shared'
import type { Config } from '../../config'
import type { DbLike } from '../../db/client'
import { games, packages, priceQuotes, skuPrices } from '../../db/schema'
import { AppError } from '../../core/errors'
import { hmacHex, safeEqual } from '../../core/crypto'
import { enforceRateLimit } from '../../core/rate-limit'
import { requireAuth } from '../../core/auth-hooks'
import { gateReasons, hasPlayerField, loadGateFacts } from '../catalog/gate'
import { releaseExpiredHolds } from '../catalog/inventory'
import { saleOpen } from '../ops/service'

type QuoteRow = typeof priceQuotes.$inferSelect

const quoteKey = (cfg: Config) => Buffer.from(hkdfSync('sha256', Buffer.from(cfg.SESSION_SECRET), Buffer.alloc(0), 'bixyshop:quote:v1', 32)).toString('base64')

/** HMAC over the canonical content (everything but confirmed_at): any changed field no longer verifies. */
const LINE_KEYS = ['packageId', 'label', 'gameName', 'quantity', 'unitPriceIrr', 'lineTotalIrr', 'skuPriceId', 'publicationId', 'ruleId', 'fxRateVersionId'] as const
function sign(cfg: Config, q: Omit<QuoteRow, 'signature' | 'confirmedAt' | 'createdAt' | 'currency'>) {
  // Fixed field order: jsonb does not keep object key order, so the stored lines are re-serialised canonically.
  const lines = q.lines.map((l) => LINE_KEYS.map((k) => l[k] ?? null))
  const canonical = JSON.stringify([q.id, q.userId, 'IRR', lines, q.subtotalIrr.toString(), q.feesIrr.toString(), q.taxIrr.toString(), q.totalIrr.toString(), q.expiresAt.toISOString(), q.previousQuoteId, q.requiresConfirmation])
  return hmacHex(quoteKey(cfg), canonical)
}

export function quoteDto(q: QuoteRow, now = new Date()): QuoteDto {
  return {
    id: q.id,
    currency: 'IRR',
    lines: q.lines as unknown as QuoteLineDto[],
    subtotalIrr: q.subtotalIrr.toString(),
    feesIrr: q.feesIrr.toString(),
    taxIrr: q.taxIrr.toString(),
    totalIrr: q.totalIrr.toString(),
    createdAt: q.createdAt.toISOString(),
    expiresAt: q.expiresAt.toISOString(),
    expired: q.expiresAt <= now,
    previousQuoteId: q.previousQuoteId,
    requiresConfirmation: q.requiresConfirmation,
    confirmedAt: q.confirmedAt?.toISOString() ?? null,
  }
}

/** The customer's own quote with a valid signature (expired or not). */
async function ownQuote(db: DbLike, cfg: Config, id: string, userId: string) {
  const [q] = await db.select().from(priceQuotes).where(eq(priceQuotes.id, id))
  if (!q || q.userId !== userId) throw new AppError('NOT_FOUND')
  if (!safeEqual(q.signature, sign(cfg, q))) throw new AppError('QUOTE_INVALID')
  return q
}

/**
 * The sale gate and stock, re-checked on the server: approved supplier review, listing, sale switch, stale-rate
 * pause, a current price and enough stock. Refuses with NOT_PURCHASABLE (reasons per package).
 */
export async function checkPurchasable(db: DbLike, cfg: Config, lines: { packageId: string; quantity: number }[], now = new Date()) {
  // Expired holds go back on sale first, so the stock seen here is current.
  await releaseExpiredHolds(db, now)
  const ids = lines.map((l) => l.packageId)
  const rows = await db.select({ p: packages, g: games }).from(packages).innerJoin(games, eq(games.id, packages.gameId)).where(inArray(packages.id, ids))
  if (rows.length !== ids.length) throw new AppError('NOT_FOUND')
  const facts = await loadGateFacts(db, rows.map((r) => r.p))
  const checkoutOpen = await saleOpen(db, cfg)
  const refused: { packageId: string; reasons: string[] }[] = []
  for (const { p, g } of rows) {
    const stock = facts.stock.get(p.id) ?? 0
    const reasons: string[] = gateReasons({
      game: g,
      pkg: p,
      review: facts.reviews.get(p.id) ?? null,
      hasPlayerField: hasPlayerField(facts.fields.get(p.gameId) ?? [], p.id),
      pricePaused: !!p.fxSeriesId && facts.pausedSeries.has(p.fxSeriesId),
      stock,
      checkoutOpen,
      now,
    })
    if (!p.skuPriceId && !reasons.includes('NO_PRICE')) reasons.push('NO_PRICE')
    const qty = lines.find((l) => l.packageId === p.id)!.quantity
    if (!reasons.length && stock < qty) reasons.push('OUT_OF_STOCK')
    if (reasons.length) refused.push({ packageId: p.id, reasons })
  }
  if (refused.length) throw new AppError('NOT_PURCHASABLE', { details: { packages: refused } })
  return rows
}

/**
 * For BIXY-05 checkout: the quote, only while it is unexpired, untampered, owned by the customer, (for a requote)
 * confirmed, and its packages still pass the sale gate with enough stock. Call it before holding stock, in the
 * order transaction; the hold stays the authoritative stock check. Otherwise QUOTE_EXPIRED / QUOTE_INVALID /
 * QUOTE_CONFIRMATION_REQUIRED / NOT_PURCHASABLE / NOT_FOUND. The quoted amounts are used unchanged.
 */
export async function loadValidQuote(db: DbLike, cfg: Config, id: string, userId: string, now = new Date()) {
  const q = await ownQuote(db, cfg, id, userId)
  if (q.expiresAt <= now) throw new AppError('QUOTE_EXPIRED', { details: { quoteId: q.id, expiresAt: q.expiresAt.toISOString() } })
  if (q.requiresConfirmation && !q.confirmedAt) throw new AppError('QUOTE_CONFIRMATION_REQUIRED', { details: { quoteId: q.id } })
  await checkPurchasable(db, cfg, (q.lines as unknown as QuoteLineDto[]).map((l) => ({ packageId: l.packageId, quantity: l.quantity })), now)
  return quoteDto(q, now)
}

/** Prices lines from the published SKU prices after re-checking the sale gate and stock on the server. */
export async function createQuote(
  db: DbLike,
  cfg: Config,
  userId: string,
  lines: { packageId: string; quantity: number }[],
  prev: QuoteRow | null = null,
  now = new Date(),
) {
  const rows = await checkPurchasable(db, cfg, lines, now)
  const prices = await db.select().from(skuPrices).where(inArray(skuPrices.id, rows.map((r) => r.p.skuPriceId!)))
  const out: QuoteLineDto[] = lines.map((l) => {
    const { p, g } = rows.find((r) => r.p.id === l.packageId)!
    const sp = prices.find((s) => s.id === p.skuPriceId)!
    if (sp.priceIrr === null || sp.priceIrr !== p.priceIrr) throw new Error('published price out of step with sku_prices')
    return {
      packageId: p.id,
      label: p.label,
      gameName: g.nameEn,
      quantity: l.quantity,
      unitPriceIrr: sp.priceIrr.toString(),
      lineTotalIrr: (sp.priceIrr * BigInt(l.quantity)).toString(),
      skuPriceId: sp.id,
      publicationId: sp.publicationId,
      ruleId: sp.ruleId,
      fxRateVersionId: sp.fxRateVersionId,
    }
  })
  const subtotal = out.reduce((s, l) => s + BigInt(l.lineTotalIrr), 0n)
  // ponytail: no fee or tax policy is approved, so both are an explicit 0 IRR; add them here when one is.
  const fees = 0n
  const tax = 0n
  const changed = !!prev && (prev.totalIrr !== subtotal + fees + tax || JSON.stringify((prev.lines as unknown as QuoteLineDto[]).map((l) => l.unitPriceIrr)) !== JSON.stringify(out.map((l) => l.unitPriceIrr)))
  const base = {
    id: randomUUID(),
    userId,
    lines: out as unknown as Record<string, unknown>[],
    subtotalIrr: subtotal,
    feesIrr: fees,
    taxIrr: tax,
    totalIrr: subtotal + fees + tax,
    expiresAt: new Date(now.getTime() + cfg.QUOTE_TTL_SECONDS * 1000),
    previousQuoteId: prev?.id ?? null,
    // A requote always needs the customer's confirmation, changed or not (prompt 03 item 5).
    requiresConfirmation: !!prev,
  }
  const [q] = await db.insert(priceQuotes).values({ ...base, currency: 'IRR', signature: sign(cfg, base), createdAt: now }).returning()
  return { quote: q!, changed }
}

export async function quoteRoutes(app: FastifyInstance): Promise<void> {
  const auth = { preHandler: requireAuth }
  const limit = (userId: string) => enforceRateLimit(app.db, `quote:user:${userId}`, { limit: 30, windowSeconds: 60 })
  const uuid = (v: string) => {
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v)) throw new AppError('NOT_FOUND')
    return v
  }

  app.post('/api/checkout/quote', auth, async (req, reply) => {
    const me = req.session!.user.id
    await limit(me)
    const b = quoteBody.parse(req.body)
    const { quote } = await createQuote(app.db, app.config, me, b.lines)
    return reply.status(201).send({ quote: quoteDto(quote) })
  })

  app.get<{ Params: { id: string } }>('/api/checkout/quote/:id', auth, async (req) => ({ quote: quoteDto(await ownQuote(app.db, app.config, uuid(req.params.id), req.session!.user.id)) }))

  app.post<{ Params: { id: string } }>('/api/checkout/quote/:id/validate', auth, async (req) => ({ quote: await loadValidQuote(app.db, app.config, uuid(req.params.id), req.session!.user.id) }))

  /** Same lines at today's prices; the new quote needs the customer's confirmation before use. */
  app.post<{ Params: { id: string } }>('/api/checkout/quote/:id/requote', auth, async (req, reply) => {
    const me = req.session!.user.id
    await limit(me)
    const prev = await ownQuote(app.db, app.config, uuid(req.params.id), me)
    const lines = (prev.lines as unknown as QuoteLineDto[]).map((l) => ({ packageId: l.packageId, quantity: l.quantity }))
    const { quote, changed } = await createQuote(app.db, app.config, me, lines, prev)
    return reply.status(201).send({ quote: quoteDto(quote), previous: quoteDto(prev), changed })
  })

  app.post<{ Params: { id: string } }>('/api/checkout/quote/:id/confirm', auth, async (req) => {
    const me = req.session!.user.id
    const q = await ownQuote(app.db, app.config, uuid(req.params.id), me)
    if (q.expiresAt <= new Date()) throw new AppError('QUOTE_EXPIRED', { details: { quoteId: q.id } })
    if (!q.confirmedAt) await app.db.update(priceQuotes).set({ confirmedAt: new Date() }).where(eq(priceQuotes.id, q.id))
    return { quote: await loadValidQuote(app.db, app.config, q.id, me) }
  })
}
