// BIXY-05 customer cart and orders, and the admin order list/detail (PRD §3.3, §4.2, §7, §11). Server-side RBAC:
// customers see only their own orders; staff need `view`; fulfilment identifiers need `fulfil`, payment
// references and evidence need `fulfil` or `finance`. Codes are shown once, only to the buyer.
import type { FastifyInstance, FastifyRequest } from 'fastify'
import { and, asc, count, desc, eq, inArray, isNotNull, sql } from 'drizzle-orm'
import {
  LINE_STATUS_FA,
  ORDER_STATUS_FA,
  adminOrdersQuery,
  cartLineBody,
  cartLineUpdateBody,
  normalizeIranMobile,
  orderCreateBody,
  type CartLineDto,
  type LineStatus,
  type OrderDto,
  type OrderStatus,
  type OrderTab,
} from '@bixyshop/shared'
import type { Db, DbLike } from '../../db/client'
import { cartLines, deliveries, games, inventoryUnits, orderEvents, orderLines, orders, packages, payments, refunds, users } from '../../db/schema'
import { AppError } from '../../core/errors'
import { writeAudit } from '../../core/audit'
import { enforceRateLimit } from '../../core/rate-limit'
import { requireAuth, requirePermission } from '../../core/auth-hooks'
import { adminPhone } from '../admin'
import { decryptSecret } from '../staff/mfa'
import { vaultKeys } from '../catalog/inventory'
import { createQuote, quoteDto } from '../pricing/quotes'
import { customerLevel } from '../kyc/service'
import { checkLineFields, createOrder, closeUnpaid, lockOrder, resumeOrder, type OrderRow } from './service'
import { findOrder } from '../fulfillment/service'

const uuidParam = (v: unknown) => {
  const s = String(v ?? '')
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s)) throw new AppError('NOT_FOUND')
  return s
}
const iso = (d: Date | null | undefined) => d?.toISOString() ?? null
const MASK = '•••'

export function eventTitle(e: typeof orderEvents.$inferSelect, lineNo: number | null) {
  if (e.kind === 'created') return 'سفارش ثبت شد'
  if (e.kind === 'status') return ORDER_STATUS_FA[e.toStatus as OrderStatus] ?? e.toStatus ?? ''
  if (e.kind === 'line') return `ردیف ${lineNo ?? ''}: ${LINE_STATUS_FA[e.toStatus as LineStatus] ?? e.toStatus}`
  if (e.kind === 'payment.started') return 'پرداخت شروع شد'
  if (e.kind === 'refund.approved') return 'برگشت وجه تأیید شد'
  if (e.kind === 'refund.rejected') return 'درخواست برگشت وجه رد شد'
  return e.note ?? e.kind
}

/** One order with lines, payments, refunds and history. `staff` = the viewer's permissions (null = the buyer). */
export async function orderDto(db: DbLike, o: OrderRow, staff: readonly string[] | null = null): Promise<OrderDto & Record<string, unknown>> {
  const [lines, pays, refs, evs] = [
    await db.select().from(orderLines).where(eq(orderLines.orderId, o.id)).orderBy(asc(orderLines.lineNo)),
    await db.select().from(payments).where(eq(payments.orderId, o.id)).orderBy(asc(payments.createdAt)),
    await db.select().from(refunds).where(eq(refunds.orderId, o.id)).orderBy(asc(refunds.createdAt)),
    await db.select().from(orderEvents).where(eq(orderEvents.orderId, o.id)).orderBy(asc(orderEvents.createdAt), asc(orderEvents.id)),
  ]
  const dels = lines.length ? await db.select().from(deliveries).where(inArray(deliveries.lineId, lines.map((l) => l.id))) : []
  const lineNo = new Map(lines.map((l) => [l.id, l.lineNo]))
  const seeFields = !staff || staff.includes('fulfil')
  const seeRefs = !staff || staff.includes('fulfil') || staff.includes('finance')
  return {
    id: o.id,
    number: o.number,
    status: o.status,
    currency: 'IRR',
    subtotalIrr: o.subtotalIrr.toString(),
    feesIrr: o.feesIrr.toString(),
    taxIrr: o.taxIrr.toString(),
    totalIrr: o.totalIrr.toString(),
    quoteId: o.quoteId,
    requiredLevel: o.requiredLevel,
    createdAt: o.createdAt.toISOString(),
    expiresAt: iso(o.expiresAt),
    paidAt: iso(o.paidAt),
    held: !!o.holdReason,
    lines: lines.map((l) => {
      const d = dels.find((x) => x.lineId === l.id)
      return {
        id: l.id,
        lineNo: l.lineNo,
        packageId: l.packageId,
        gameName: l.gameName,
        label: l.label,
        fulfillmentType: l.fulfillmentType,
        quantity: l.quantity,
        unitPriceIrr: l.unitPriceIrr.toString(),
        lineTotalIrr: l.lineTotalIrr.toString(),
        fields: l.fields.map((f) => ({ ...f, value: seeFields ? f.value : MASK })),
        status: l.status,
        updatedAt: l.updatedAt.toISOString(),
        deliveredAt: iso(d?.createdAt),
        codeAvailable: !staff && d?.kind === 'code' && !d.disclosedAt,
        codeShownAt: iso(d?.disclosedAt),
        ...(staff
          ? {
              assigneeId: l.assigneeId,
              attempts: l.attempts,
              lastError: l.lastError,
              etaAt: iso(l.etaAt),
              overdue: !!l.alertedAt && (l.status === 'queued' || l.status === 'in_progress'),
              evidence: seeRefs && d ? { kind: d.kind, units: d.unitIds.length, ...d.evidence, deliveredBy: d.deliveredBy } : null,
            }
          : {}),
      }
    }),
    payments: pays.map((p) => ({
      id: p.id,
      status: p.status,
      amountIrr: p.amountIrr.toString(),
      walletIrr: p.walletIrr.toString(),
      refId: seeRefs ? p.providerTxnId : p.providerTxnId ? MASK : null,
      createdAt: p.createdAt.toISOString(),
      verifiedAt: iso(p.verifiedAt),
      ...(staff && seeRefs ? { merchantRef: p.merchantRef, provider: p.provider, failureReason: p.failureReason } : {}),
    })),
    refunds: refs.map((r) => ({ id: r.id, lineNo: r.lineId ? (lineNo.get(r.lineId) ?? null) : null, amountIrr: r.amountIrr.toString(), status: r.status, createdAt: r.createdAt.toISOString() })),
    events: evs
      .filter((e) => staff || e.customerVisible)
      .map((e) => ({ kind: e.kind, titleFa: eventTitle(e, e.lineId ? (lineNo.get(e.lineId) ?? null) : null), lineNo: e.lineId ? (lineNo.get(e.lineId) ?? null) : null, at: e.createdAt.toISOString(), ...(staff ? { actorUserId: e.actorUserId, note: e.note } : {}) })),
    ...(staff ? { holdReason: o.holdReason } : {}),
  }
}

async function cartView(db: DbLike, userId: string): Promise<CartLineDto[]> {
  const rows = await db
    .select({ c: cartLines, p: packages, g: games })
    .from(cartLines)
    .innerJoin(packages, eq(packages.id, cartLines.packageId))
    .innerJoin(games, eq(games.id, packages.gameId))
    .where(eq(cartLines.userId, userId))
    .orderBy(asc(cartLines.createdAt), asc(cartLines.id))
  const out: CartLineDto[] = []
  for (const { c, p, g } of rows)
    out.push({
      id: c.id,
      packageId: p.id,
      gameSlug: g.slug,
      gameName: g.nameEn,
      label: p.label,
      image: g.artworkPermissionRef ? g.image : null,
      quantity: c.quantity,
      fields: await checkLineFields(db, p, c.fields).catch(() => Object.entries(c.fields).map(([key, value]) => ({ key, label: key, value }))),
      unitPriceIrr: p.priceIrr?.toString() ?? null,
    })
  return out
}

/** Statuses (and line conditions) behind each admin tab. */
function tabWhere(tab: OrderTab) {
  const st = (...s: OrderStatus[]) => inArray(orders.status, s)
  const lineCond = (cond: ReturnType<typeof sql>) => sql`exists (select 1 from order_lines l where l.order_id = ${orders.id} and ${cond})`
  switch (tab) {
    case 'unpaid':
      return st('PAYMENT_PENDING', 'PAYMENT_FAILED')
    case 'kyc':
      return st('KYC_REQUIRED', 'REVIEW_REQUIRED')
    case 'queue':
      return st('FULFILLMENT_PENDING', 'FULFILLING')
    case 'followup':
      return st('FULFILLMENT_FAILED')
    case 'overdue':
      return lineCond(sql`l.alerted_at is not null and l.status in ('queued', 'in_progress')`)
    case 'refund':
      return sql`(${orders.status} = 'REFUND_PENDING' or exists (select 1 from refunds r where r.order_id = ${orders.id} and r.status = 'requested'))`
    case 'disputed':
      return sql`(${orders.status} = 'DISPUTED' or ${orders.holdReason} is not null)`
    case 'done':
      return st('DELIVERED', 'COMPLETED', 'REFUNDED')
    default:
      return undefined
  }
}

const PAGE = 20

export async function orderRoutes(app: FastifyInstance): Promise<void> {
  const auth = { preHandler: requireAuth }
  const me = (req: FastifyRequest) => req.session!.user.id
  /** The buyer's own order by id or by its number («1042», as the design links it). */
  const ownOrder = async (db: Db | DbLike, id: string, userId: string) => {
    const [o] = await db.select().from(orders).where(/^\d{1,12}$/.test(id) ? eq(orders.number, Number(id)) : eq(orders.id, uuidParam(id)))
    if (!o || o.userId !== userId) throw new AppError('NOT_FOUND')
    return o
  }

  // ---- cart ------------------------------------------------------------------------------------------------

  app.get('/api/cart', auth, async (req) => ({ lines: await cartView(app.db, me(req)) }))

  app.post('/api/cart/lines', auth, async (req, reply) => {
    await enforceRateLimit(app.db, `cart:user:${me(req)}`, { limit: 60, windowSeconds: 60 })
    const b = cartLineBody.parse(req.body)
    const [p] = await app.db.select().from(packages).innerJoin(games, eq(games.id, packages.gameId)).where(eq(packages.id, b.packageId))
    if (!p || p.games.status !== 'published' || p.games.isDemo || !p.packages.listed) throw new AppError('NOT_FOUND')
    await checkLineFields(app.db, p.packages, b.fields)
    const [{ n }] = (await app.db.select({ n: count() }).from(cartLines).where(eq(cartLines.userId, me(req)))) as [{ n: number }]
    if (n >= 20) throw new AppError('CONFLICT', { details: { reason: 'CART_FULL' } })
    const [c] = await app.db.insert(cartLines).values({ userId: me(req), packageId: b.packageId, quantity: b.quantity, fields: b.fields }).returning()
    return reply.status(201).send({ line: { id: c!.id }, lines: await cartView(app.db, me(req)) })
  })

  app.patch<{ Params: { id: string } }>('/api/cart/lines/:id', auth, async (req) => {
    const b = cartLineUpdateBody.parse(req.body)
    const [row] = await app.db.select().from(cartLines).innerJoin(packages, eq(packages.id, cartLines.packageId)).where(and(eq(cartLines.id, uuidParam(req.params.id)), eq(cartLines.userId, me(req))))
    if (!row) throw new AppError('NOT_FOUND')
    if (b.fields) await checkLineFields(app.db, row.packages, b.fields)
    await app.db.update(cartLines).set({ ...b, updatedAt: new Date() }).where(eq(cartLines.id, row.cart_lines.id))
    return { lines: await cartView(app.db, me(req)) }
  })

  app.delete<{ Params: { id: string } }>('/api/cart/lines/:id', auth, async (req) => {
    await app.db.delete(cartLines).where(and(eq(cartLines.id, uuidParam(req.params.id)), eq(cartLines.userId, me(req))))
    return { lines: await cartView(app.db, me(req)) }
  })

  /** A signed quote of the whole cart (rows of one package add up to one quote line). */
  app.post('/api/cart/quote', auth, async (req, reply) => {
    await enforceRateLimit(app.db, `quote:user:${me(req)}`, { limit: 30, windowSeconds: 60 })
    const rows = await app.db.select().from(cartLines).where(eq(cartLines.userId, me(req))).orderBy(asc(cartLines.createdAt))
    if (!rows.length) throw new AppError('CONFLICT', { details: { reason: 'CART_EMPTY' } })
    const sum = new Map<string, number>()
    for (const r of rows) sum.set(r.packageId, (sum.get(r.packageId) ?? 0) + r.quantity)
    // ponytail: a package's rows share one quote line, so its total quantity is capped at 10 like a quote line.
    if ([...sum.values()].some((q) => q > 10)) throw new AppError('CONFLICT', { details: { reason: 'QUANTITY_LIMIT' } })
    const { quote } = await createQuote(app.db, app.config, me(req), [...sum].map(([packageId, quantity]) => ({ packageId, quantity })))
    return reply.status(201).send({ quote: quoteDto(quote) })
  })

  // ---- orders ----------------------------------------------------------------------------------------------

  app.post('/api/orders', auth, async (req, reply) => {
    await enforceRateLimit(app.db, `order:user:${me(req)}`, { limit: 20, windowSeconds: 60 })
    const { quoteId } = orderCreateBody.parse(req.body)
    const { order, created } = await createOrder(app.db, app.config, me(req), quoteId, req.ipHash)
    return reply.status(created ? 201 : 200).send({ order: await orderDto(app.db, order) })
  })

  app.get<{ Querystring: { page?: string } }>('/api/orders', auth, async (req) => {
    const page = Math.max(1, Math.min(1000, Number(req.query.page) || 1))
    const where = eq(orders.userId, me(req))
    const rows = await app.db.select().from(orders).where(where).orderBy(desc(orders.createdAt)).limit(PAGE).offset((page - 1) * PAGE)
    const [{ n }] = (await app.db.select({ n: count() }).from(orders).where(where)) as [{ n: number }]
    return { orders: await Promise.all(rows.map((o) => orderDto(app.db, o))), page, pages: Math.max(1, Math.ceil(n / PAGE)), total: n }
  })

  app.get<{ Params: { id: string } }>('/api/orders/:id', auth, async (req) => ({ order: await orderDto(app.db, await ownOrder(app.db, req.params.id, me(req))) }))

  /** Re-runs the KYC gate on a held order (the server decides; READY holds stock and opens payment). */
  app.post<{ Params: { id: string } }>('/api/orders/:id/resume', auth, async (req) => {
    const o = await ownOrder(app.db, req.params.id, me(req))
    return { order: await orderDto(app.db, await resumeOrder(app.db, app.config, o.id)) }
  })

  app.post<{ Params: { id: string } }>('/api/orders/:id/cancel', auth, async (req) => {
    const o = await ownOrder(app.db, req.params.id, me(req))
    const after = await app.db.transaction(async (tx) => {
      const locked = (await lockOrder(tx, o.id))!
      const live = await tx.select({ id: payments.id }).from(payments).where(and(eq(payments.orderId, o.id), inArray(payments.status, ['created', 'pending', 'unknown'])))
      if (live.length) throw new AppError('CONFLICT', { details: { reason: 'PAYMENT_IN_PROGRESS' } })
      const u = await closeUnpaid(tx, locked, 'CANCELLED', me(req), 'cancelled by the customer')
      await writeAudit(tx, { actorUserId: me(req), ipHash: req.ipHash, action: 'order.cancel', targetType: 'order', targetId: o.id, metadata: { number: o.number } })
      return u
    })
    return { order: await orderDto(app.db, after) }
  })

  /** One-time code disclosure to the authenticated buyer (PRD §4.2, §7); audited without the code. */
  app.post<{ Params: { id: string; lineNo: string } }>('/api/orders/:id/lines/:lineNo/code', auth, async (req) => {
    await enforceRateLimit(app.db, `code:user:${me(req)}`, { limit: 20, windowSeconds: 3600 })
    const o = await ownOrder(app.db, req.params.id, me(req))
    return app.db.transaction(async (tx) => {
      // A dispute (chargeback) or a risk hold freezes undisclosed codes until staff release the order.
      const cur = (await lockOrder(tx, o.id))!
      if (cur.holdReason || cur.status === 'DISPUTED') throw new AppError('CONFLICT', { details: { reason: 'ORDER_HELD' } })
      const [l] = await tx.select().from(orderLines).where(and(eq(orderLines.orderId, o.id), eq(orderLines.lineNo, Number(req.params.lineNo) || 0)))
      if (!l || l.fulfillmentType !== 'code') throw new AppError('NOT_FOUND')
      if (l.status !== 'delivered') throw new AppError('CONFLICT', { details: { reason: 'LINE_STATE', status: l.status } })
      const [d] = await tx.update(deliveries).set({ disclosedAt: new Date() }).where(and(eq(deliveries.lineId, l.id), sql`${deliveries.disclosedAt} is null`)).returning()
      if (!d) throw new AppError('CODE_ALREADY_SHOWN')
      const units = await tx.select({ codeEnc: inventoryUnits.codeEnc }).from(inventoryUnits).where(inArray(inventoryUnits.id, d.unitIds))
      const key = vaultKeys(app.config).enc
      await writeAudit(tx, { actorUserId: me(req), ipHash: req.ipHash, action: 'order.code.disclose', targetType: 'order_line', targetId: l.id, metadata: { orderId: o.id, count: units.length } })
      return { codes: units.map((u) => decryptSecret(key, l.packageId, u.codeEnc)) }
    })
  })

  // ---- admin -----------------------------------------------------------------------------------------------

  const view = { preHandler: requirePermission('view') }

  app.get('/api/admin/orders', view, async (req) => {
    const q = adminOrdersQuery.parse(req.query)
    const perms = req.session!.user.permissions
    const phone = q.customer ? normalizeIranMobile(q.customer) : null
    const where = and(tabWhere(q.tab), phone ? sql`${orders.userId} = (select id from users where phone_e164 = ${phone})` : undefined)
    const rows = await app.db
      .select({ o: orders, phone: users.phoneE164 })
      .from(orders)
      .innerJoin(users, eq(users.id, orders.userId))
      .where(where)
      .orderBy(desc(orders.createdAt))
      .limit(PAGE)
      .offset((q.page - 1) * PAGE)
    const [{ n }] = (await app.db.select({ n: count() }).from(orders).where(where)) as [{ n: number }]
    const counts = Object.fromEntries(
      await Promise.all(['all', 'unpaid', 'kyc', 'queue', 'followup', 'refund', 'done'].map(async (t) => [t, ((await app.db.select({ n: count() }).from(orders).where(tabWhere(t as OrderTab))) as [{ n: number }])[0].n])),
    )
    const lines = rows.length ? await app.db.select().from(orderLines).where(inArray(orderLines.orderId, rows.map((r) => r.o.id))) : []
    const ids = [...new Set(lines.map((l) => l.assigneeId).filter((x): x is string => !!x))]
    const names = new Map(ids.length ? (await app.db.select({ id: users.id, name: users.displayName }).from(users).where(inArray(users.id, ids))).map((u) => [u.id, u.name]) : [])
    return {
      orders: await Promise.all(
        rows.map(async (r) => {
          const ls = lines.filter((l) => l.orderId === r.o.id).sort((a, b) => a.lineNo - b.lineNo)
          return {
            id: r.o.id,
            number: r.o.number,
            status: r.o.status,
            createdAt: r.o.createdAt.toISOString(),
            phone: adminPhone(r.phone, perms),
            level: await customerLevel(app.db, r.o.userId),
            totalIrr: r.o.totalIrr.toString(),
            held: !!r.o.holdReason,
            lines: ls.map((l) => ({ lineNo: l.lineNo, label: l.label, gameName: l.gameName, status: l.status, assignee: l.assigneeId ? (names.get(l.assigneeId) ?? 'همکار') : null })),
          }
        }),
      ),
      page: q.page,
      pages: Math.max(1, Math.ceil(n / PAGE)),
      total: n,
      counts,
    }
  })

  app.get<{ Params: { ref: string } }>('/api/admin/orders/:ref', view, async (req) => {
    const perms = req.session!.user.permissions
    const o = await findOrder(app.db, req.params.ref)
    const [u] = await app.db.select().from(users).where(eq(users.id, o.userId))
    const dto = await orderDto(app.db, o, perms)
    const staffIds = [...new Set([...dto.lines.map((l) => (l as { assigneeId?: string | null }).assigneeId), ...dto.events.map((e) => (e as { actorUserId?: string | null }).actorUserId)].filter((x): x is string => !!x))]
    const names = staffIds.length ? await app.db.select({ id: users.id, name: users.displayName }).from(users).where(inArray(users.id, staffIds)) : []
    const [{ n }] = (await app.db.select({ n: count() }).from(orders).where(and(eq(orders.userId, o.userId), isNotNull(orders.paidAt)))) as [{ n: number }]
    return {
      order: dto,
      customer: { id: o.userId, phone: adminPhone(u!.phoneE164, perms), name: u!.displayName, level: await customerLevel(app.db, o.userId), paidOrders: n },
      names: Object.fromEntries(names.map((x) => [x.id, x.name ?? 'همکار'])),
      me: req.session!.user.id,
    }
  })
}
