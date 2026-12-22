// BIXY-05 fulfilment queue, row actions, refunds, refund policy and wallets (PRD §2, §4.2, §7). Server-side RBAC:
// `fulfil` works the queue, `assign` moves rows between colleagues, `fulfil` or `finance` asks for a refund,
// `finance` decides it (never the requester), `settings` changes the refund policy, `verification` / `finance`
// release a held order.
import type { FastifyInstance, FastifyRequest } from 'fastify'
import { and, asc, desc, eq, inArray, sql } from 'drizzle-orm'
import { assignBody, deliverBody, failBody, noteBody, queueQuery, reasonBody, refundPolicyBody, walletPolicyBody, type Permission } from '@bixyshop/shared'
import { orderLines, orders, refunds, users, walletTransactions } from '../../db/schema'
import { AppError } from '../../core/errors'
import { requireAuth, requirePermission, requireStaff } from '../../core/auth-hooks'
import { adminPhone } from '../admin'
import { customerLevel } from '../kyc/service'
import { assignLine, claimLine, decideRefund, deliverLine, failLine, refundPolicy, releaseOrder, requestRefund, setRefundPolicy, setWalletPolicy, unassignLine, walletBalance, walletPolicy, type Actor } from './service'

const anyOf = (perms: Permission[]) => async (req: FastifyRequest) => {
  await requireStaff(req)
  if (!perms.some((p) => req.session!.user.permissions.includes(p))) throw new AppError('FORBIDDEN')
}
const uuidParam = (v: unknown) => {
  const s = String(v ?? '')
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s)) throw new AppError('NOT_FOUND')
  return s
}
const rowNo = (v: unknown) => {
  const n = Number(v)
  if (!Number.isInteger(n) || n < 1 || n > 100) throw new AppError('NOT_FOUND')
  return n
}
const lineOut = (l: { lineNo: number; status: string; assigneeId: string | null }) => ({ line: { lineNo: l.lineNo, status: l.status, assigneeId: l.assigneeId } })
const actor = (req: FastifyRequest): Actor => ({ id: req.session!.user.id, permissions: req.session!.user.permissions, ipHash: req.ipHash })

const WALLET_KIND_FA: Record<string, string> = { refund: 'برگشت وجه', adjust: 'اصلاح کیف پول', payment: 'پرداخت سفارش', topup: 'شارژ کیف پول' }

export async function fulfillmentRoutes(app: FastifyInstance): Promise<void> {
  const fulfil = { preHandler: requirePermission('fulfil') }
  type Row = { Params: { ref: string; row: string } }

  /** The shared queue: paid rows waiting for a person (codes go out automatically and never appear here). */
  app.get('/api/admin/queue', fulfil, async (req) => {
    const { tab } = queueQuery.parse(req.query)
    const me = req.session!.user.id
    const where =
      tab === 'mine'
        ? and(eq(orderLines.assigneeId, me), inArray(orderLines.status, ['in_progress', 'failed']))
        : tab === 'followup'
          ? eq(orderLines.status, 'failed')
          : tab === 'done'
            ? and(eq(orderLines.status, 'delivered'), sql`${orderLines.updatedAt} > now() - interval '1 day'`)
            : inArray(orderLines.status, ['queued', 'in_progress'])
    const rows = await app.db
      .select({ l: orderLines, o: orders })
      .from(orderLines)
      .innerJoin(orders, eq(orders.id, orderLines.orderId))
      .where(and(where, sql`${orderLines.fulfillmentType} <> 'code'`))
      .orderBy(asc(orderLines.updatedAt))
      .limit(100)
    const ids = [...new Set(rows.map((r) => r.l.assigneeId).filter((x): x is string => !!x))]
    const names = new Map(ids.length ? (await app.db.select({ id: users.id, name: users.displayName }).from(users).where(inArray(users.id, ids))).map((u) => [u.id, u.name ?? 'همکار']) : [])
    const lineCounts = new Map<string, number>()
    if (rows.length)
      for (const c of await app.db.select({ orderId: orderLines.orderId, n: sql<number>`count(*)::int` }).from(orderLines).where(inArray(orderLines.orderId, [...new Set(rows.map((r) => r.o.id))])).groupBy(orderLines.orderId))
        lineCounts.set(c.orderId, c.n)
    const counts = (await app.db.execute<{ queue: number; mine: number; followup: number; done: number }>(sql`
      select count(*) filter (where status in ('queued','in_progress'))::int as queue,
             count(*) filter (where assignee_id = ${me} and status in ('in_progress','failed'))::int as mine,
             count(*) filter (where status = 'failed')::int as followup,
             count(*) filter (where status = 'delivered' and updated_at > now() - interval '1 day')::int as done
      from order_lines where fulfillment_type <> 'code'`)).rows[0]
    return {
      rows: await Promise.all(
        rows.map(async ({ l, o }) => ({
          orderId: o.id,
          number: o.number,
          lineNo: l.lineNo,
          of: lineCounts.get(o.id) ?? 1,
          gameName: l.gameName,
          label: l.label,
          fields: l.fields,
          status: l.status,
          held: !!o.holdReason,
          assignee: l.assigneeId ? { id: l.assigneeId, name: names.get(l.assigneeId) ?? 'همکار', me: l.assigneeId === me } : null,
          level: await customerLevel(app.db, o.userId),
          overdue: !!l.alertedAt,
          updatedAt: l.updatedAt.toISOString(),
          paidAt: o.paidAt?.toISOString() ?? null,
        })),
      ),
      counts,
    }
  })

  /** Colleagues who can take a row (choices of «تغییر مسئول»). */
  app.get('/api/admin/fulfillment/staff', { preHandler: requirePermission('assign') }, async () => {
    const rows = await app.db.execute<{ id: string; name: string | null }>(sql`
      select distinct u.id, u.display_name as name from users u join user_roles r on r.user_id = u.id
      where r.role in ('fulfillment_operator', 'super_admin') and u.status = 'active' order by u.display_name`)
    return { staff: rows.rows.map((r) => ({ id: r.id, name: r.name ?? 'همکار' })) }
  })

  app.post<Row>('/api/admin/orders/:ref/rows/:row/claim', fulfil, async (req) => lineOut(await claimLine(app.db, req.params.ref, rowNo(req.params.row), actor(req))))
  app.post<Row>('/api/admin/orders/:ref/rows/:row/done', fulfil, async (req) => {
    const b = deliverBody.parse(req.body ?? {})
    return lineOut(await deliverLine(app.db, req.params.ref, rowNo(req.params.row), actor(req), { reference: b.reference ?? null, note: b.note ?? null }))
  })
  app.post<Row>('/api/admin/orders/:ref/rows/:row/followup', fulfil, async (req) => lineOut(await failLine(app.db, req.params.ref, rowNo(req.params.row), actor(req), failBody.parse(req.body).reason)))
  app.post<Row>('/api/admin/orders/:ref/rows/:row/assign', { preHandler: requirePermission('assign') }, async (req) => lineOut(await assignLine(app.db, req.params.ref, rowNo(req.params.row), actor(req), assignBody.parse(req.body).staffId)))
  app.post<Row>('/api/admin/orders/:ref/rows/:row/unassign', { preHandler: requirePermission('assign') }, async (req) => lineOut(await unassignLine(app.db, req.params.ref, rowNo(req.params.row), actor(req), reasonBody.parse(req.body).reason)))
  app.post<Row>('/api/admin/orders/:ref/rows/:row/refund', { preHandler: anyOf(['fulfil', 'finance']) }, async (req, reply) =>
    reply.status(201).send({ refund: refundDto(await requestRefund(app.db, req.params.ref, rowNo(req.params.row), actor(req), reasonBody.parse(req.body).reason)) }),
  )
  app.post<{ Params: { ref: string } }>('/api/admin/orders/:ref/release', { preHandler: anyOf(['verification', 'finance']) }, async (req) => {
    const o = await releaseOrder(app.db, req.params.ref, actor(req), noteBody.parse(req.body ?? {}).note ?? 'released')
    return { order: { id: o!.id, status: o!.status } }
  })

  // ---- refunds (finance) ------------------------------------------------------------------------------------

  const finance = { preHandler: requirePermission('finance') }
  const refundDto = (r: typeof refunds.$inferSelect) => ({ id: r.id, orderId: r.orderId, lineId: r.lineId, paymentId: r.paymentId, amountIrr: r.amountIrr.toString(), reason: r.reason, status: r.status, requestedBy: r.requestedBy, decidedBy: r.decidedBy, decisionNote: r.decisionNote, createdAt: r.createdAt.toISOString(), decidedAt: r.decidedAt?.toISOString() ?? null })

  app.get<{ Querystring: { status?: string } }>('/api/admin/refunds', finance, async (req) => {
    const rows = await app.db
      .select({ r: refunds, number: orders.number, phone: users.phoneE164, lineNo: orderLines.lineNo, label: orderLines.label })
      .from(refunds)
      .innerJoin(orders, eq(orders.id, refunds.orderId))
      .innerJoin(users, eq(users.id, orders.userId))
      .leftJoin(orderLines, eq(orderLines.id, refunds.lineId))
      .where(req.query.status === 'decided' ? sql`${refunds.status} <> 'requested'` : eq(refunds.status, 'requested'))
      .orderBy(desc(refunds.createdAt))
      .limit(100)
    const perms = req.session!.user.permissions
    return { refunds: rows.map((x) => ({ ...refundDto(x.r), number: x.number, phone: adminPhone(x.phone, perms), lineNo: x.lineNo, label: x.label, mine: x.r.requestedBy === req.session!.user.id })) }
  })
  app.post<{ Params: { id: string } }>('/api/admin/refunds/:id/approve', finance, async (req) => ({ refund: refundDto(await decideRefund(app.db, uuidParam(req.params.id), actor(req), 'approve', noteBody.parse(req.body ?? {}).note ?? null)) }))
  app.post<{ Params: { id: string } }>('/api/admin/refunds/:id/reject', finance, async (req) => ({ refund: refundDto(await decideRefund(app.db, uuidParam(req.params.id), actor(req), 'reject', reasonBody.parse(req.body).reason)) }))

  app.get('/api/admin/settings/refund-policy', { preHandler: anyOf(['finance', 'settings']) }, async () => ({ policy: await refundPolicy(app.db) }))
  app.put('/api/admin/settings/refund-policy', { preHandler: requirePermission('settings') }, async (req) => ({ policy: await setRefundPolicy(app.db, actor(req), refundPolicyBody.parse(req.body)) }))

  app.get('/api/admin/settings/wallet', { preHandler: anyOf(['finance', 'settings']) }, async () => ({ policy: await walletPolicy(app.db) }))
  app.put('/api/admin/settings/wallet', { preHandler: requirePermission('settings') }, async (req) => ({ policy: await setWalletPolicy(app.db, actor(req), walletPolicyBody.parse(req.body)) }))

  // ---- wallets ----------------------------------------------------------------------------------------------

  const walletRows = (userId: string) => app.db.select().from(walletTransactions).where(eq(walletTransactions.userId, userId)).orderBy(desc(walletTransactions.createdAt)).limit(100)

  /** The customer's own wallet: balance and history (the internal reason is staff-only, D8). */
  app.get('/api/account/wallet', { preHandler: requireAuth }, async (req) => {
    const me = req.session!.user.id
    const { topupMinIrr, topupMaxIrr } = await walletPolicy(app.db)
    return {
      balanceIrr: (await walletBalance(app.db, me)).toString(),
      topup: { minIrr: topupMinIrr, maxIrr: topupMaxIrr },
      transactions: (await walletRows(me)).map((t) => ({ id: t.id, kind: t.kind, kindFa: WALLET_KIND_FA[t.kind] ?? t.kind, status: t.status, amountIrr: t.amountIrr.toString(), balanceAfterIrr: t.balanceAfterIrr.toString(), orderId: t.orderId, createdAt: t.createdAt.toISOString() })),
    }
  })

  /** Finance view: recent wallet transactions of every customer (or one by phone) with the reason and the actor. */
  app.get<{ Querystring: { userId?: string } }>('/api/admin/wallet/transactions', finance, async (req) => {
    const perms = req.session!.user.permissions
    const rows = await app.db
      .select({ t: walletTransactions, phone: users.phoneE164 })
      .from(walletTransactions)
      .innerJoin(users, eq(users.id, walletTransactions.userId))
      .where(req.query.userId ? eq(walletTransactions.userId, uuidParam(req.query.userId)) : undefined)
      .orderBy(desc(walletTransactions.createdAt))
      .limit(100)
    return { transactions: rows.map(({ t, phone }) => ({ id: t.id, phone: adminPhone(phone, perms), kind: t.kind, kindFa: WALLET_KIND_FA[t.kind] ?? t.kind, status: t.status, amountIrr: t.amountIrr.toString(), balanceAfterIrr: t.balanceAfterIrr.toString(), reason: t.reason, actorUserId: t.actorUserId, createdAt: t.createdAt.toISOString() })) }
  })
}
