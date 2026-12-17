// BIXY-07 admin operations API: role-filtered overview, margin report (+ CSV without sensitive values), operational
// alerts, emergency switches and modules, vendor onboarding matrix with two-person approval, launch gate, and the
// customer's own data export / deletion request.
import type { FastifyInstance, FastifyRequest } from 'fastify'
import { and, desc, eq, isNull, sql } from 'drizzle-orm'
import { isSupportDesk, modulesBody, reportQuery, vendorBody, vendorPatchBody, type Permission } from '@bixyshop/shared'
import { opsAlerts, orders, supportTickets, users, vendorOnboarding, walletTransactions } from '../../db/schema'
import { AppError } from '../../core/errors'
import { writeAudit } from '../../core/audit'
import { enforceRateLimit } from '../../core/rate-limit'
import { requireAuth, requirePermission, requireStaff } from '../../core/auth-hooks'
import { openTicket } from '../support/service'
import { inRange, launchGate, openAlertsFor, opsSwitches, reportRange, seesAlert, setSwitches, tehranDay } from './service'

const uuidParam = (v: unknown) => {
  const s = String(v ?? '')
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s)) throw new AppError('NOT_FOUND')
  return s
}
const perms = (req: FastifyRequest) => req.session!.user.permissions
const has = (req: FastifyRequest, ...p: Permission[]) => p.some((x) => perms(req).includes(x))
const me = (req: FastifyRequest) => req.session!.user.id
const n = (v: unknown) => Number(v ?? 0)
const irr = (v: unknown) => (v == null ? '0' : String(v).split('.')[0]!)

/** Approved refunds of order line `l` (IRR); a refunded line keeps its sunk cost, so margin = line - refunds - cost. */
const lineRefunds = sql`coalesce((select sum(f.amount_irr) from refunds f where f.line_id = l.id and f.status = 'approved'), 0)`

const REPORT_PAGE = 50
const CSV_MAX = 5000

/** Margin rows: revenue of paid lines, approved refunds, expected margin from the cost the price was computed with. */
async function marginRows(app: FastifyInstance, q: ReturnType<typeof reportQuery.parse>, r: { from: string; to: string }, limit: number, offset: number) {
  const like = q.q ? `%${q.q.toLowerCase()}%` : null
  const search = like ? sql`and (g.search_text like ${like} or lower(p.label) like ${like})` : sql``
  if (q.group === 'batch') {
    // Delivered code units at their batch's actual paid cost per unit (fees included; USD at the batch's rate).
    const res = await app.db.execute(sql`
      select b.id as key, b.invoice_ref as name, s.name as supplier, p.label, g.name_en as game, b.currency,
        count(*)::int as units, count(distinct o.id)::int as orders, sum(l.unit_price_irr)::text as revenue,
        round(sum(${lineRefunds} / l.quantity::numeric))::text as refunds,
        case when b.currency = 'USD' and b.usd_irr_rate is null then null
          else round((b.amount_paid_minor + b.fees_minor)::numeric / b.units_received * case when b.currency = 'USD' then b.usd_irr_rate / 100 else 1 end) end::text as unit_cost
      from deliveries d
      join order_lines l on l.id = d.line_id join orders o on o.id = l.order_id
      join inventory_units u on u.id = any(d.unit_ids) join supplier_batches b on b.id = u.batch_id
      join suppliers s on s.id = b.supplier_id join packages p on p.id = b.package_id join games g on g.id = p.game_id
      where o.paid_at is not null and ${inRange('o.paid_at', r)} ${search}
      group by b.id, s.name, p.label, g.name_en order by sum(l.unit_price_irr) desc limit ${limit} offset ${offset}`)
    return res.rows.map((x: any) => {
      const revenue = BigInt(x.revenue)
      const refunds = BigInt(irr(x.refunds))
      const margin = x.unit_cost == null ? null : revenue - refunds - BigInt(x.unit_cost) * BigInt(x.units)
      return { key: x.key, name: `${x.game} · ${x.label} · ${x.supplier} · ${x.name}`, orders: x.orders, units: x.units, revenueIrr: revenue.toString(), refundsIrr: refunds.toString(), netIrr: (revenue - refunds).toString(), unitCostIrr: x.unit_cost, expectedMarginIrr: margin?.toString() ?? null, marginBp: margin == null || revenue === 0n ? null : Number((margin * 10000n) / revenue), costUnknownUnits: margin == null ? x.units : 0 }
    })
  }
  const key = q.group === 'game' ? sql`g.id` : sql`p.id`
  const name = q.group === 'game' ? sql`g.name_en` : sql`g.name_en || ' · ' || p.label`
  const res = await app.db.execute(sql`
    select ${key} as key, ${name} as name, count(distinct o.id)::int as orders, sum(l.quantity)::int as units,
      sum(l.line_total_irr)::text as revenue,
      coalesce(sum(${lineRefunds}), 0)::text as refunds,
      sum(case when sp.inputs->>'costIrr' is not null then l.line_total_irr - ${lineRefunds} - round((sp.inputs->>'costIrr')::numeric * l.quantity) end)::text as margin,
      sum(case when sp.inputs->>'costIrr' is null then l.quantity else 0 end)::int as unknown
    from order_lines l join orders o on o.id = l.order_id join sku_prices sp on sp.id = l.sku_price_id
    join packages p on p.id = l.package_id join games g on g.id = p.game_id
    where o.paid_at is not null and ${inRange('o.paid_at', r)} ${search}
    group by ${key}, ${name} order by sum(l.line_total_irr) desc limit ${limit} offset ${offset}`)
  return res.rows.map((x: any) => {
    const revenue = BigInt(x.revenue)
    const refunds = BigInt(x.refunds)
    const margin = x.margin == null ? null : BigInt(irr(x.margin))
    return { key: x.key, name: x.name, orders: x.orders, units: x.units, revenueIrr: revenue.toString(), refundsIrr: refunds.toString(), netIrr: (revenue - refunds).toString(), unitCostIrr: null, expectedMarginIrr: margin?.toString() ?? null, marginBp: margin == null || revenue === 0n ? null : Number((margin * 10000n) / revenue), costUnknownUnits: x.unknown }
  })
}

/** CSV cell: quoted, and a leading = + - @ is neutralised so a spreadsheet never runs it as a formula. */
const cell = (v: unknown) => {
  const s = v == null ? '' : String(v)
  return `"${(/^[=+\-@\t\r]/.test(s) && !/^-?\d+$/.test(s) ? `'${s}` : s).replace(/"/g, '""')}"`
}

export async function opsRoutes(app: FastifyInstance): Promise<void> {
  const staff = { preHandler: requireStaff }
  const settings = { preHandler: requirePermission('settings') }
  const reports = {
    preHandler: async (req: FastifyRequest) => {
      await requireStaff(req)
      if (!has(req, 'finance', 'rates', 'settings')) throw new AppError('FORBIDDEN')
    },
  }

  // ---- overview (PRD §9): every section only for the roles that act on it ------------------------------------

  app.get('/api/admin/dashboard', staff, async (req) => {
    const r = reportRange(reportQuery.parse(req.query))
    const roles = req.session!.user.roles
    const out: Record<string, unknown> = { range: r, switches: await opsSwitches(app.db) }
    const one = async (q: ReturnType<typeof sql>) => (await app.db.execute(q)).rows[0] as Record<string, unknown>

    if (has(req, 'finance', 'rates', 'settings')) {
      const s = await one(sql`
        select count(*)::int as orders, coalesce(sum(o.total_irr), 0)::text as gross,
          (select coalesce(sum(f.amount_irr), 0) from refunds f where f.status = 'approved' and ${inRange('f.decided_at', r)})::text as refunds,
          (select coalesce(sum(case when sp.inputs->>'costIrr' is not null then l.line_total_irr - ${lineRefunds} - round((sp.inputs->>'costIrr')::numeric * l.quantity) end), 0)
             from order_lines l join orders o2 on o2.id = l.order_id join sku_prices sp on sp.id = l.sku_price_id where o2.paid_at is not null and ${inRange('o2.paid_at', r)})::text as margin,
          (select coalesce(sum(case when sp.inputs->>'costIrr' is null then l.quantity else 0 end), 0)
             from order_lines l join orders o2 on o2.id = l.order_id join sku_prices sp on sp.id = l.sku_price_id where o2.paid_at is not null and ${inRange('o2.paid_at', r)})::int as unknown
        from orders o where o.paid_at is not null and ${inRange('o.paid_at', r)}`)
      const days = await app.db.execute(sql`
        select (o.paid_at at time zone 'Asia/Tehran')::date::text as day, sum(o.total_irr)::text as gross
        from orders o where o.paid_at is not null and (o.paid_at at time zone 'Asia/Tehran')::date > (now() at time zone 'Asia/Tehran')::date - 7
        group by 1 order by 1`)
      const gross = BigInt(irr(s.gross))
      const refunds = BigInt(irr(s.refunds))
      out.sales = { orders: n(s.orders), grossIrr: gross.toString(), refundsIrr: refunds.toString(), netIrr: (gross - refunds).toString(), expectedMarginIrr: irr(s.margin), costUnknownUnits: n(s.unknown), days: days.rows }
    }
    if (has(req, 'fulfil')) {
      const q = await one(sql`select count(*)::int as open, count(*) filter (where assignee_id is null)::int as unassigned, count(*) filter (where alerted_at is not null)::int as overdue from order_lines where status in ('queued', 'in_progress')`)
      const f = await one(sql`select count(*)::int as n from order_lines where status = 'failed'`)
      out.queue = { open: n(q.open), unassigned: n(q.unassigned), overdue: n(q.overdue), followup: n(f.n) }
    }
    if (has(req, 'verification')) {
      const k = await one(sql`select count(*)::int as n, min(created_at)::text as oldest from kyc_requests where status in ('manual_review', 'provider_pending')`)
      const o = await one(sql`select count(*)::int as n from orders where status = 'REVIEW_REQUIRED'`)
      out.kyc = { waiting: n(k.n), oldestAt: k.oldest ? new Date(String(k.oldest)).toISOString() : null, ordersInReview: n(o.n) }
    }
    if (isSupportDesk(roles)) {
      const t = await one(sql`select count(*)::int as n, min(created_at)::text as oldest from support_tickets where status in ('OPEN', 'WAITING_FOR_STAFF', 'ESCALATED')`)
      out.tickets = { unanswered: n(t.n), oldestAt: t.oldest ? new Date(String(t.oldest)).toISOString() : null }
    }
    if (has(req, 'finance')) {
      const f = await one(sql`select count(*)::int as n from refunds where status = 'requested'`)
      const p = await one(sql`select count(*)::int as n from payments where status = 'unknown'`)
      out.refunds = { requested: n(f.n) }
      out.incidents = { paymentsUnknown: n(p.n) }
    }
    if (has(req, 'edit')) {
      const low = await app.db.execute(sql`
        select * from (select p.id, p.label, g.name_en as game, p.low_stock_threshold as threshold,
          coalesce((select sum(b.units_available) from supplier_batches b where b.package_id = p.id
            and b.supplier_id = (select pr.supplier_id from publisher_policy_reviews pr where pr.package_id = p.id and pr.status = 'approved' order by pr.decided_at desc limit 1)
            and (b.expires_at is null or b.expires_at > now())), 0)::int as available
        from packages p join games g on g.id = p.game_id where p.listed and p.available and not g.is_demo) s
        where s.available <= s.threshold order by s.available limit 20`)
      out.lowStock = low.rows
    }
    if (has(req, 'settings', 'finance')) {
      const down = await app.db.execute(sql`select provider, kind, status::text as status, checked_at as "checkedAt" from provider_health where status in ('down', 'degraded')`)
      out.providersDown = down.rows
    }
    out.alerts = (await openAlertsFor(app.db, roles, perms(req))).slice(0, 20).map((a) => ({ id: a.id, kind: a.kind, severity: a.severity, text: a.text, subjectType: a.subjectType, subjectId: a.subjectId, createdAt: a.createdAt.toISOString() }))
    return out
  })

  app.post<{ Params: { id: string } }>('/api/admin/ops/alerts/:id/ack', staff, async (req) => {
    const id = uuidParam(req.params.id)
    const [a] = await app.db.select().from(opsAlerts).where(eq(opsAlerts.id, id))
    if (!a || !seesAlert(a.permission, req.session!.user.roles, perms(req))) throw new AppError('NOT_FOUND')
    const [done] = await app.db.update(opsAlerts).set({ acknowledgedBy: me(req), acknowledgedAt: new Date() }).where(and(eq(opsAlerts.id, id), isNull(opsAlerts.acknowledgedAt))).returning()
    if (!done) throw new AppError('CONFLICT', { details: { reason: 'ALREADY_ACKNOWLEDGED' } })
    await writeAudit(app.db, { actorUserId: me(req), ipHash: req.ipHash, action: 'ops.alert.ack', targetType: 'ops_alert', targetId: id, metadata: { kind: a.kind } })
    return { alert: { id, acknowledgedAt: done.acknowledgedAt!.toISOString() } }
  })

  // ---- margin report by game / package / batch, with CSV export ------------------------------------------------

  app.get('/api/admin/reports/margin', reports, async (req, reply) => {
    const q = reportQuery.parse(req.query)
    const r = reportRange(q)
    if (q.format === 'csv') {
      await enforceRateLimit(app.db, `report:csv:${me(req)}`, { limit: 20, windowSeconds: 3600 })
      const rows = await marginRows(app, q, r, CSV_MAX + 1, 0)
      // Never a silently cut file: finance sums it. A narrower range or group is asked for instead.
      if (rows.length > CSV_MAX) throw new AppError('VALIDATION_FAILED', { details: { reason: 'TOO_MANY_ROWS', max: CSV_MAX } })
      await writeAudit(app.db, { actorUserId: me(req), ipHash: req.ipHash, action: 'report.export', targetType: 'report', targetId: `margin:${q.group}`, metadata: { ...r, rows: rows.length } })
      // Aggregates only: no customer, phone, national code, code value or payment reference is ever exported.
      const head = ['group', 'key', 'name', 'orders', 'units', 'revenue_irr', 'refunds_irr', 'net_irr', 'unit_cost_irr', 'expected_margin_irr', 'margin_bp', 'cost_unknown_units']
      const body = rows.map((x) => [q.group, x.key, x.name, x.orders, x.units, x.revenueIrr, x.refundsIrr, x.netIrr, x.unitCostIrr, x.expectedMarginIrr, x.marginBp, x.costUnknownUnits].map(cell).join(','))
      return reply
        .header('content-type', 'text/csv; charset=utf-8')
        .header('content-disposition', `attachment; filename="margin-${q.group}-${r.from}-${r.to}.csv"`)
        .send(`﻿${[head.join(','), ...body].join('\r\n')}\r\n`)
    }
    const rows = await marginRows(app, q, r, REPORT_PAGE + 1, (q.page - 1) * REPORT_PAGE)
    return { range: r, group: q.group, page: q.page, hasMore: rows.length > REPORT_PAGE, rows: rows.slice(0, REPORT_PAGE), currency: 'IRR' }
  })

  // ---- modules and emergency switches ------------------------------------------------------------------------

  app.get('/api/admin/settings/modules', staff, async () => ({ switches: await opsSwitches(app.db) }))
  app.put('/api/admin/settings/modules', settings, async (req) => ({ switches: await setSwitches(app.db, { id: me(req), ipHash: req.ipHash }, modulesBody.parse(req.body)) }))

  // ---- vendor onboarding matrix and launch gate (super admin: `settings`) ---------------------------------------

  const vendorDto = (v: typeof vendorOnboarding.$inferSelect) => ({ ...v, iranE2eTestedAt: v.iranE2eTestedAt?.toISOString() ?? null, approvedAt: v.approvedAt?.toISOString() ?? null, createdAt: v.createdAt.toISOString(), updatedAt: v.updatedAt.toISOString() })
  app.get('/api/admin/launch-gate', settings, async () => ({
    gate: await launchGate(app.db, app.config),
    vendors: (await app.db.select().from(vendorOnboarding).orderBy(vendorOnboarding.kind, vendorOnboarding.name)).map(vendorDto),
  }))
  app.post('/api/admin/vendors', settings, async (req, reply) => {
    const b = vendorBody.parse(req.body)
    const [v] = await app.db
      .insert(vendorOnboarding)
      .values({ ...b, iranE2eTestedAt: b.iranE2eTestedAt ? new Date(b.iranE2eTestedAt) : null, proposedBy: me(req) })
      .onConflictDoNothing()
      .returning()
    if (!v) throw new AppError('CONFLICT', { details: { reason: 'VENDOR_EXISTS' } })
    await writeAudit(app.db, { actorUserId: me(req), ipHash: req.ipHash, action: 'vendor.propose', targetType: 'vendor', targetId: v.id, metadata: { kind: v.kind, name: v.name, status: v.status } })
    return reply.status(201).send({ vendor: vendorDto(v) })
  })
  /** Any edit returns an approved row to `evaluating`: a changed contract or test needs a fresh second approval. */
  app.patch<{ Params: { id: string } }>('/api/admin/vendors/:id', settings, async (req) => {
    const b = vendorPatchBody.parse(req.body)
    return app.db.transaction(async (tx) => {
      const [before] = await tx.select().from(vendorOnboarding).where(eq(vendorOnboarding.id, uuidParam(req.params.id))).for('update')
      if (!before) throw new AppError('NOT_FOUND')
      const patch = { ...b, iranE2eTestedAt: b.iranE2eTestedAt === undefined ? undefined : b.iranE2eTestedAt ? new Date(b.iranE2eTestedAt) : null }
      const [v] = await tx
        .update(vendorOnboarding)
        .set({ ...patch, status: b.status ?? (before.status === 'approved' ? 'evaluating' : before.status), approvedBy: null, approvedAt: null, proposedBy: me(req), updatedAt: new Date() })
        .where(eq(vendorOnboarding.id, before.id))
        .returning()
      await writeAudit(tx, { actorUserId: me(req), ipHash: req.ipHash, action: 'vendor.update', targetType: 'vendor', targetId: before.id, metadata: { before: vendorDto(before), after: vendorDto(v!) } })
      return { vendor: vendorDto(v!) }
    })
  })
  /** Second person (separation of duties): the last editor cannot approve; contract, evidence and an Iran test are required. */
  app.post<{ Params: { id: string } }>('/api/admin/vendors/:id/approve', settings, async (req) =>
    app.db.transaction(async (tx) => {
      const [v] = await tx.select().from(vendorOnboarding).where(eq(vendorOnboarding.id, uuidParam(req.params.id))).for('update')
      if (!v) throw new AppError('NOT_FOUND')
      if (v.proposedBy === me(req)) throw new AppError('SEPARATION_OF_DUTIES')
      if (v.status === 'approved') throw new AppError('CONFLICT', { details: { reason: 'ALREADY_APPROVED' } })
      if (!v.contractRef || !v.evidenceRef || !v.iranE2eTestedAt) throw new AppError('CONFLICT', { details: { reason: 'EVIDENCE_MISSING' } })
      const [a] = await tx.update(vendorOnboarding).set({ status: 'approved', approvedBy: me(req), approvedAt: new Date(), updatedAt: new Date() }).where(eq(vendorOnboarding.id, v.id)).returning()
      await writeAudit(tx, { actorUserId: me(req), ipHash: req.ipHash, action: 'vendor.approve', targetType: 'vendor', targetId: v.id, metadata: { kind: v.kind, name: v.name, contractRef: v.contractRef, proposedBy: v.proposedBy } })
      return { vendor: vendorDto(a!) }
    }),
  )

  // ---- the customer's own data (PRD §12 privacy: access and deletion workflows) ---------------------------------

  /**
   * Data access: the account's own records, without staff notes, codes, national code or payment references.
   * Retention rules are review-required, so deletion is a request that staff handle (a ticket), never automatic.
   */
  app.get('/api/account/data-export', { preHandler: requireAuth }, async (req, reply) => {
    await enforceRateLimit(app.db, `account:export:${me(req)}`, { limit: 5, windowSeconds: 3600 })
    const [u] = await app.db.select().from(users).where(eq(users.id, me(req)))
    const os = await app.db.select({ number: orders.number, status: orders.status, totalIrr: orders.totalIrr, createdAt: orders.createdAt, paidAt: orders.paidAt }).from(orders).where(eq(orders.userId, me(req))).orderBy(desc(orders.createdAt))
    const ts = await app.db.select({ number: supportTickets.number, subject: supportTickets.subject, status: supportTickets.status, createdAt: supportTickets.createdAt }).from(supportTickets).where(eq(supportTickets.userId, me(req)))
    const ws = await app.db.select({ kind: walletTransactions.kind, amountIrr: walletTransactions.amountIrr, createdAt: walletTransactions.createdAt }).from(walletTransactions).where(eq(walletTransactions.userId, me(req)))
    const kyc = await app.db.execute(sql`select level, source, verified_at as "verifiedAt", national_code_last4 is not null as "nationalCodeOnFile" from kyc_profiles where user_id = ${me(req)}`)
    await writeAudit(app.db, { actorUserId: me(req), ipHash: req.ipHash, action: 'privacy.export', targetType: 'user', targetId: me(req) })
    const big = (_k: string, v: unknown) => (typeof v === 'bigint' ? v.toString() : v)
    return reply
      .header('content-disposition', `attachment; filename="bixyshop-data-${tehranDay(new Date())}.json"`)
      .header('content-type', 'application/json; charset=utf-8')
      .send(JSON.stringify({ exportedAt: new Date().toISOString(), currency: 'IRR', profile: { phone: u!.phoneE164, displayName: u!.displayName, createdAt: u!.createdAt }, verification: kyc.rows[0] ?? null, orders: os, tickets: ts, wallet: ws }, big))
  })

  app.post('/api/account/deletion-request', { preHandler: requireAuth }, async (req, reply) => {
    await enforceRateLimit(app.db, `account:delete:${me(req)}`, { limit: 2, windowSeconds: 86_400 })
    const t = await app.db.transaction(async (tx) => {
      const t = await openTicket(tx, {
        userId: me(req),
        channel: 'web',
        category: 'other',
        subject: 'درخواست حذف داده‌های حساب',
        priority: 'normal',
        message: { body: 'مشتری حذف داده‌های حساب خود را خواسته است. داده‌هایی که قانون یا سوابق مالی نگه‌داشتن آن‌ها را لازم می‌داند، پس از بررسی حقوقی نگه داشته می‌شوند.', author: 'system' },
        actorUserId: me(req),
        ipHash: req.ipHash,
      })
      await writeAudit(tx, { actorUserId: me(req), ipHash: req.ipHash, action: 'privacy.deletion.request', targetType: 'support_ticket', targetId: t.id })
      return t
    })
    return reply.status(201).send({ ticket: { number: t.number } })
  })
}
