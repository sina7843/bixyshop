// BIXY-05 fulfilment and money back (PRD §4.2, §7): the shared queue (claim, deliver with evidence, follow-up,
// assign / back to queue), refunds requested by staff and decided by a different finance person (to the wallet,
// DECISIONS item 9), the reviewable refund policy, the wallet ledger and releasing a held order.
import { and, eq, sql } from 'drizzle-orm'
import { permissionsFor, type LineStatus } from '@bixyshop/shared'
import type { Db, DbLike } from '../../db/client'
import { appSettings, deliveries, inventoryUnits, orderLines, orders, refunds, supplierBatches, suppliers, userRoles, walletTransactions } from '../../db/schema'
import { repriceIfCostBased } from '../pricing/service'
import { AppError } from '../../core/errors'
import { writeAudit } from '../../core/audit'
import { approvedSupplierOf } from '../catalog/gate'
import { SMS_TEXT, assertFulfilable, autoDeliverCodes, lockOrder, notify, orderEvent, recompute, setLine, setStatus, tomanText, type LineRow, type OrderRow } from '../orders/service'

export interface Actor {
  id: string
  permissions: readonly string[]
  ipHash: string | null
}

/** `/admin/orders/:ref`: the order uuid or its number («1042»). */
export async function findOrder(db: DbLike, ref: string) {
  const where = /^\d{1,12}$/.test(ref) ? eq(orders.number, Number(ref)) : /^[0-9a-f-]{36}$/i.test(ref) ? eq(orders.id, ref) : null
  if (!where) throw new AppError('NOT_FOUND')
  const [o] = await db.select().from(orders).where(where)
  if (!o) throw new AppError('NOT_FOUND')
  return o
}

/** Locks the order, then the line (always in that order, so concurrent row actions serialise per order). */
async function lockRow(tx: DbLike, ref: string, lineNo: number) {
  const o = await lockOrder(tx, (await findOrder(tx, ref)).id)
  const [l] = await tx.select().from(orderLines).where(and(eq(orderLines.orderId, o!.id), eq(orderLines.lineNo, lineNo))).for('update')
  if (!l) throw new AppError('NOT_FOUND')
  return { o: o!, l }
}

/** Supplier outage pause: a suspended approved supplier stops manual fulfilment of its packages. */
async function assertSupplierActive(tx: DbLike, packageId: string) {
  const [s] = await tx.select({ status: suppliers.status }).from(suppliers).where(sql`${suppliers.id} = ${approvedSupplierOf(packageId)}`)
  if (!s || s.status !== 'active') throw new AppError('CONFLICT', { details: { reason: 'SUPPLIER_PAUSED' } })
}

const audit = (tx: DbLike, a: Actor, action: string, l: LineRow, metadata: Record<string, unknown> = {}) =>
  writeAudit(tx, { actorUserId: a.id, ipHash: a.ipHash, action, targetType: 'order_line', targetId: l.id, metadata: { orderId: l.orderId, lineNo: l.lineNo, ...metadata } })

/** First claim wins (row lock + conditional update); a follow-up line can be claimed again (retry). */
export async function claimLine(db: Db, ref: string, lineNo: number, a: Actor, assignee = a.id) {
  return db.transaction(async (tx) => {
    const { o, l } = await lockRow(tx, ref, lineNo)
    if (l.fulfillmentType === 'code') throw new AppError('CONFLICT', { details: { reason: 'AUTOMATIC_LINE' } })
    if (l.status === 'in_progress' && assignee === a.id) throw new AppError('CONFLICT', { details: { reason: 'TAKEN', mine: l.assigneeId === a.id } })
    await assertFulfilable(tx, o)
    await assertSupplierActive(tx, l.packageId)
    const u = await setLine(tx, l, assignee === a.id ? ['queued', 'failed'] : ['queued', 'failed', 'in_progress'], 'in_progress', a.id, { assigneeId: assignee, attempts: l.attempts + 1 })
    await audit(tx, a, assignee === a.id ? 'fulfillment.claim' : 'fulfillment.assign', l, { assigneeId: assignee, previousAssignee: l.assigneeId })
    await recompute(tx, o.id, a.id)
    return u
  })
}

/** D14: give a row to another colleague who holds «انجام سفارش» (`fulfil`). */
export async function assignLine(db: Db, ref: string, lineNo: number, a: Actor, staffId: string) {
  const roles = (await db.select({ role: userRoles.role }).from(userRoles).where(eq(userRoles.userId, staffId))).map((r) => r.role)
  if (!permissionsFor(roles).includes('fulfil')) throw new AppError('VALIDATION_FAILED', { details: [{ path: 'staffId', code: 'custom', message: 'needs the fulfil permission' }] })
  return claimLine(db, ref, lineNo, a, staffId)
}

export async function unassignLine(db: Db, ref: string, lineNo: number, a: Actor, reason: string) {
  return db.transaction(async (tx) => {
    const { o, l } = await lockRow(tx, ref, lineNo)
    const u = await setLine(tx, l, ['in_progress'], 'queued', a.id, { assigneeId: null }, reason)
    await audit(tx, a, 'fulfillment.unassign', l, { previousAssignee: l.assigneeId, reason })
    await recompute(tx, o.id, a.id)
    return u
  })
}

/** Delivery needs evidence and the assignee (or `assign`); a second delivery of the line is refused by the unique key. */
export async function deliverLine(db: Db, ref: string, lineNo: number, a: Actor, evidence: { reference: string | null; note: string | null }) {
  return db.transaction(async (tx) => {
    const { o, l } = await lockRow(tx, ref, lineNo)
    if (l.status !== 'in_progress') throw new AppError('CONFLICT', { details: { reason: 'LINE_STATE', status: l.status } })
    if (l.assigneeId !== a.id && !a.permissions.includes('assign')) throw new AppError('FORBIDDEN', { details: { reason: 'NOT_ASSIGNEE' } })
    await assertFulfilable(tx, o)
    const [d] = await tx
      .insert(deliveries)
      .values({ lineId: l.id, kind: l.fulfillmentType === 'player_topup' ? 'topup' : 'manual', evidence: { method: 'operator_confirmation', reference: evidence.reference, note: evidence.note }, deliveredBy: a.id })
      .onConflictDoNothing()
      .returning()
    if (!d) throw new AppError('CONFLICT', { details: { reason: 'ALREADY_DELIVERED' } })
    const u = await setLine(tx, l, ['in_progress'], 'delivered', a.id)
    await audit(tx, a, 'fulfillment.deliver', l, { deliveryId: d.id, hasReference: !!evidence.reference })
    await notify(tx, o.userId, 'line_delivered', SMS_TEXT.delivered(o.number, l.lineNo, l.label), o.id)
    await recompute(tx, o.id, a.id)
    return u
  })
}

/** «نیازمند پیگیری»: the line failed; the order shows it, staff get the incident and the customer an SMS. */
export async function failLine(db: Db, ref: string, lineNo: number, a: Actor, reason: string) {
  return db.transaction(async (tx) => {
    const { o, l } = await lockRow(tx, ref, lineNo)
    if (l.status === 'in_progress' && l.assigneeId !== a.id && !a.permissions.includes('assign')) throw new AppError('FORBIDDEN', { details: { reason: 'NOT_ASSIGNEE' } })
    const u = await setLine(tx, l, ['in_progress'], 'failed', a.id, { lastError: reason })
    await orderEvent(tx, o.id, 'incident.fulfillment_failed', { lineId: l.id, actor: a.id, visible: false, note: reason })
    await audit(tx, a, 'fulfillment.fail', l, { reason })
    await notify(tx, o.userId, 'line_followup', SMS_TEXT.followup(o.number, l.lineNo), o.id)
    await recompute(tx, o.id, a.id)
    return u
  })
}

// ---- refunds and the wallet ------------------------------------------------------------------------------------

export interface RefundPolicy {
  deliveredRefundable: boolean
  note: string
  updatedAt: string | null
}
/** Default: delivered lines are refundable too (no blanket "non-refundable"), every refund is reviewed by finance. */
export async function refundPolicy(db: DbLike): Promise<RefundPolicy> {
  const [r] = await db.select().from(appSettings).where(eq(appSettings.key, 'refund_policy'))
  return r ? { ...(r.value as { deliveredRefundable: boolean; note: string }), updatedAt: r.updatedAt.toISOString() } : { deliveredRefundable: true, note: 'پیش‌فرض، در انتظار بررسی حقوقی', updatedAt: null }
}
export async function setRefundPolicy(db: Db, a: Actor, value: { deliveredRefundable: boolean; note: string }) {
  return db.transaction(async (tx) => {
    const before = await refundPolicy(tx)
    await tx.insert(appSettings).values({ key: 'refund_policy', value, updatedBy: a.id }).onConflictDoUpdate({ target: appSettings.key, set: { value, updatedBy: a.id, updatedAt: new Date() } })
    await writeAudit(tx, { actorUserId: a.id, ipHash: a.ipHash, action: 'refund.policy.change', targetType: 'setting', targetId: 'refund_policy', metadata: { before: before.deliveredRefundable, after: value.deliveredRefundable, note: value.note } })
    return refundPolicy(tx)
  })
}

/**
 * Client rule (2026-12-22): the bank returns the money of a disputed order, so the shop never pays it back a second
 * time to the wallet. Once finance lifts the dispute (`releaseOrder`), refunds work again.
 */
function assertNotDisputed(o: OrderRow) {
  if (o.status === 'DISPUTED' || o.holdReason === 'dispute') throw new AppError('ORDER_DISPUTED')
}

const REFUNDABLE: LineStatus[] = ['queued', 'in_progress', 'failed', 'delivered']

/** Staff ask for a line refund; the line pauses (refund_pending) until finance decides. */
export async function requestRefund(db: Db, ref: string, lineNo: number, a: Actor, reason: string) {
  return db.transaction(async (tx) => {
    const { o, l } = await lockRow(tx, ref, lineNo)
    assertNotDisputed(o)
    if (!REFUNDABLE.includes(l.status)) throw new AppError('CONFLICT', { details: { reason: 'LINE_STATE', status: l.status } })
    if (l.status === 'delivered' && !(await refundPolicy(tx)).deliveredRefundable) throw new AppError('CONFLICT', { details: { reason: 'REFUND_NOT_ELIGIBLE' } })
    const [r] = await tx.insert(refunds).values({ orderId: o.id, lineId: l.id, amountIrr: l.lineTotalIrr, reason, previousLineStatus: l.status, requestedBy: a.id }).onConflictDoNothing().returning()
    if (!r) throw new AppError('CONFLICT', { details: { reason: 'REFUND_OPEN' } })
    await setLine(tx, l, REFUNDABLE, 'refund_pending', a.id, { assigneeId: null }, reason)
    await audit(tx, a, 'refund.request', l, { refundId: r.id, amountIrr: r.amountIrr.toString() })
    await recompute(tx, o.id, a.id)
    return r
  })
}

/** Appends a wallet transaction under a per-customer lock; the balance never goes below zero (CHECK). */
export async function walletPost(tx: DbLike, userId: string, amountIrr: bigint, row: { kind: string; refundId?: string; paymentId?: string; orderId?: string; reason?: string; actorUserId?: string | null }) {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${'bixyshop:wallet:' + userId}))`)
  const balance = await walletBalance(tx, userId)
  if (balance + amountIrr < 0n) throw new AppError('WALLET_INSUFFICIENT')
  const [t] = await tx
    .insert(walletTransactions)
    // clock_timestamp (not the transaction start) so the listing order follows the lock order.
    .values({ userId, amountIrr, balanceAfterIrr: balance + amountIrr, kind: row.kind, refundId: row.refundId ?? null, paymentId: row.paymentId ?? null, orderId: row.orderId ?? null, reason: row.reason ?? null, actorUserId: row.actorUserId ?? null, createdAt: sql`clock_timestamp()` })
    .returning()
  return t!
}
/** The balance is the sum of the `done` rows: independent of row order, so concurrent posts can never read a stale "last row". */
export async function walletBalance(db: DbLike, userId: string) {
  const [r] = await db
    .select({ b: sql<string>`coalesce(sum(${walletTransactions.amountIrr}), 0)::text` })
    .from(walletTransactions)
    .where(and(eq(walletTransactions.userId, userId), eq(walletTransactions.status, 'done')))
  return BigInt(r?.b ?? '0')
}

export interface WalletPolicy {
  topupMinIrr: string
  topupMaxIrr: string | null
  updatedAt: string | null
}
/** DECISIONS item 9: the minimum (and an optional maximum) top-up are admin settings. Default: the design's 50,000 toman. */
export async function walletPolicy(db: DbLike): Promise<WalletPolicy> {
  const [r] = await db.select().from(appSettings).where(eq(appSettings.key, 'wallet_policy'))
  return r ? { ...(r.value as { topupMinIrr: string; topupMaxIrr: string | null }), updatedAt: r.updatedAt.toISOString() } : { topupMinIrr: '500000', topupMaxIrr: null, updatedAt: null }
}
export async function setWalletPolicy(db: Db, a: Actor, value: { topupMinIrr: string; topupMaxIrr: string | null }) {
  return db.transaction(async (tx) => {
    const before = await walletPolicy(tx)
    await tx.insert(appSettings).values({ key: 'wallet_policy', value, updatedBy: a.id }).onConflictDoUpdate({ target: appSettings.key, set: { value, updatedBy: a.id, updatedAt: new Date() } })
    await writeAudit(tx, { actorUserId: a.id, ipHash: a.ipHash, action: 'wallet.policy.change', targetType: 'setting', targetId: 'wallet_policy', metadata: { before: { min: before.topupMinIrr, max: before.topupMaxIrr }, after: { min: value.topupMinIrr, max: value.topupMaxIrr } } })
    return walletPolicy(tx)
  })
}

/** A refunded code line that never went out: its still-reserved vault rows go back on sale (delivered rows stay delivered). */
async function restockCodes(tx: DbLike, l: LineRow, actor: string) {
  const units = await tx
    .update(inventoryUnits)
    .set({ status: 'available', holdId: null, updatedAt: new Date() })
    .where(and(eq(inventoryUnits.holdId, l.holdId!), eq(inventoryUnits.status, 'reserved')))
    .returning({ batchId: inventoryUnits.batchId })
  const per = new Map<string, number>()
  for (const u of units) per.set(u.batchId, (per.get(u.batchId) ?? 0) + 1)
  for (const [id, n] of per) await tx.update(supplierBatches).set({ unitsAvailable: sql`${supplierBatches.unitsAvailable} + ${n}` }).where(eq(supplierBatches.id, id))
  if (units.length) {
    await orderEvent(tx, l.orderId, 'stock.returned', { lineId: l.id, actor, visible: false, metadata: { units: units.length } })
    await repriceIfCostBased(tx, l.packageId, actor)
  }
}

/** Finance decides (not the requester: RBAC-01 separation of duties); approval credits the wallet once. */
export async function decideRefund(db: Db, refundId: string, a: Actor, decision: 'approve' | 'reject', note: string | null) {
  return db.transaction(async (tx) => {
    const [r] = await tx.select().from(refunds).where(eq(refunds.id, refundId)).for('update')
    if (!r) throw new AppError('NOT_FOUND')
    if (r.status !== 'requested') throw new AppError('CONFLICT', { details: { reason: 'REFUND_DECIDED', status: r.status } })
    if (r.requestedBy === a.id) throw new AppError('SEPARATION_OF_DUTIES')
    if (decision === 'reject' && !note) throw new AppError('VALIDATION_FAILED', { details: [{ path: 'reason', code: 'required', message: 'a rejection needs a reason' }] })
    const o = (await lockOrder(tx, r.orderId)) as OrderRow
    if (decision === 'approve') assertNotDisputed(o) // a rejection stays possible, so an older request can be closed
    const now = new Date()
    const [u] = await tx.update(refunds).set({ status: decision === 'approve' ? 'approved' : 'rejected', decidedBy: a.id, decisionNote: note, decidedAt: now }).where(eq(refunds.id, r.id)).returning()
    const [l] = r.lineId ? await tx.select().from(orderLines).where(eq(orderLines.id, r.lineId)).for('update') : []
    if (decision === 'approve') {
      await walletPost(tx, o.userId, r.amountIrr, { kind: 'refund', refundId: r.id, orderId: o.id, reason: r.reason, actorUserId: a.id })
      if (l) await setLine(tx, l, ['refund_pending'], 'refunded', a.id)
      if (l?.fulfillmentType === 'code' && l.holdId) await restockCodes(tx, l, a.id)
      await notify(tx, o.userId, 'refund_done', SMS_TEXT.refunded(o.number, tomanText(r.amountIrr)), o.id)
    } else if (l) {
      // Back where it was; a row that was in progress lost its assignee at the request, so it returns to the queue.
      const prev = (r.previousLineStatus as LineStatus | null) ?? 'queued'
      await setLine(tx, l, ['refund_pending'], prev === 'in_progress' ? 'queued' : prev, a.id, {}, note)
    }
    await orderEvent(tx, o.id, `refund.${decision === 'approve' ? 'approved' : 'rejected'}`, { lineId: r.lineId, actor: a.id, metadata: { refundId: r.id } })
    await writeAudit(tx, { actorUserId: a.id, ipHash: a.ipHash, action: `refund.${decision}`, targetType: 'refund', targetId: r.id, metadata: { orderId: o.id, amountIrr: r.amountIrr.toString(), requestedBy: r.requestedBy, note } })
    await recompute(tx, o.id, a.id)
    return u!
  })
}

/**
 * Lifts a fulfilment hold: payer mismatch (risk reviewer, `verification`) or a dispute (finance, `finance`).
 * Codes waiting on the hold go out now; the order state follows its lines again.
 */
export async function releaseOrder(db: Db, ref: string, a: Actor, note: string) {
  return db.transaction(async (tx) => {
    const o = (await lockOrder(tx, (await findOrder(tx, ref)).id))!
    if (!o.holdReason) throw new AppError('CONFLICT', { details: { reason: 'NOT_HELD' } })
    const need = o.holdReason === 'dispute' ? 'finance' : 'verification'
    if (!a.permissions.includes(need)) throw new AppError('FORBIDDEN', { details: { reason: 'RELEASE_PERMISSION', needs: need } })
    if (o.userId === a.id) throw new AppError('SEPARATION_OF_DUTIES')
    const [cleared] = await tx.update(orders).set({ holdReason: null, updatedAt: new Date() }).where(eq(orders.id, o.id)).returning()
    if (o.status === 'DISPUTED') await setStatus(tx, cleared!, 'FULFILLMENT_PENDING', a.id, note)
    await orderEvent(tx, o.id, 'hold.released', { actor: a.id, visible: false, note, metadata: { holdReason: o.holdReason } })
    await writeAudit(tx, { actorUserId: a.id, ipHash: a.ipHash, action: 'order.release', targetType: 'order', targetId: o.id, metadata: { holdReason: o.holdReason, note } })
    await autoDeliverCodes(tx, o.id)
    return recompute(tx, o.id, a.id)
  })
}
