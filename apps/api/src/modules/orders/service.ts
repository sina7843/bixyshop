// BIXY-05 order lifecycle (PRD §3.3, §4.2): cart → order from a valid quote (KYC gate committed in the same
// transaction, stock held) → payment → fulfilment, with explicit state transitions, an append-only event history,
// in-app notifications that double as the SMS outbox, and the sweeper (expiry, reconciliation, overdue alarm).
import { and, asc, eq, inArray, isNull, lte, sql } from 'drizzle-orm'
import {
  KYC_HELD,
  LIVE_PAYMENT,
  OPEN_UNPAID,
  canTransition,
  checkOrderFields,
  fieldsForPackage,
  type LineStatus,
  type OrderStatus,
} from '@bixyshop/shared'
import type { Config } from '../../config'
import type { Db, DbLike } from '../../db/client'
import { cartLines, deliveries, inventoryHolds, inventoryUnits, notifications, orderEvents, orderFields, orderLines, orders, packages, payments, supplierBatches, users } from '../../db/schema'
import { AppError } from '../../core/errors'
import { writeAudit } from '../../core/audit'
import type { SmsProvider } from '../../core/sms'
import { holdStock, releaseExpiredHolds, releaseHold } from '../catalog/inventory'
import { loadValidQuote } from '../pricing/quotes'
import { repriceIfCostBased } from '../pricing/service'
import { assertPaymentAllowed, customerLevel, evaluateCheckout, raiseFlag, voidExposure } from '../kyc/service'
import { supportIncident } from '../support/service'
import { assertCheckoutOpen, raiseOpsAlert } from '../ops/service'

export type OrderRow = typeof orders.$inferSelect
export type LineRow = typeof orderLines.$inferSelect

/** After this long past its ETA a paid line raises the paid-not-delivered alarm. */
export const OVERDUE_GRACE_MS = 30 * 60_000

// ---- history, transitions, notifications -------------------------------------------------------------------

export async function orderEvent(
  tx: DbLike,
  orderId: string,
  kind: string,
  o: { lineId?: string | null; from?: string | null; to?: string | null; actor?: string | null; note?: string | null; visible?: boolean; metadata?: Record<string, unknown> } = {},
) {
  const [ev] = await tx
    .insert(orderEvents)
    .values({
      orderId,
      kind,
      lineId: o.lineId ?? null,
      fromStatus: o.from ?? null,
      toStatus: o.to ?? null,
      actorUserId: o.actor ?? null,
      note: o.note ?? null,
      customerVisible: o.visible ?? true,
      metadata: o.metadata ?? {},
    })
    .returning({ id: orderEvents.id })
  // BIXY-06: every staff-only incident reaches support once (alert + internal note on an open ticket of the order).
  if (kind.startsWith('incident.')) {
    const [l] = o.lineId ? await tx.select({ lineNo: orderLines.lineNo }).from(orderLines).where(eq(orderLines.id, o.lineId)) : []
    // Savepoint: a support-side failure never rolls back the order change or the incident event itself; it is
    // audited instead. ponytail: an after-commit support outbox would also drop the ticket lock from order txs.
    try {
      await (tx as Db).transaction((sp) => supportIncident(sp, { orderId, eventId: ev!.id, kind, lineNo: l?.lineNo ?? null }))
    } catch (err) {
      await writeAudit(tx, { action: 'support.incident.failed', targetType: 'order', targetId: orderId, metadata: { eventId: ev!.id, kind, error: err instanceof Error ? err.message.slice(0, 200) : 'unknown' } })
    }
  }
}

/** The one way an order changes state: allowed transition only, conditional on the state it was read in. */
export async function setStatus(tx: DbLike, o: OrderRow, to: OrderStatus, actor: string | null, note: string | null = null, patch: Partial<OrderRow> = {}) {
  if (o.status === to && !Object.keys(patch).length) return o
  if (o.status !== to && !canTransition(o.status, to)) throw new AppError('CONFLICT', { details: { reason: 'ORDER_STATE', from: o.status, to } })
  const [u] = await tx
    .update(orders)
    .set({ ...patch, status: to, updatedAt: new Date() })
    .where(and(eq(orders.id, o.id), eq(orders.status, o.status)))
    .returning()
  if (!u) throw new AppError('CONFLICT', { details: { reason: 'ORDER_STATE' } })
  if (o.status !== to) await orderEvent(tx, o.id, 'status', { from: o.status, to, actor, note })
  return u
}

/** A line (= fulfilment job) moves only from the expected states; a lost race gets CONFLICT. */
export async function setLine(tx: DbLike, line: LineRow, from: readonly LineStatus[], to: LineStatus, actor: string | null, patch: Partial<LineRow> = {}, note: string | null = null) {
  const [u] = await tx
    .update(orderLines)
    .set({ ...patch, status: to, updatedAt: new Date() })
    .where(and(eq(orderLines.id, line.id), inArray(orderLines.status, [...from])))
    .returning()
  if (!u) throw new AppError('CONFLICT', { details: { reason: 'LINE_STATE', status: line.status } })
  await orderEvent(tx, line.orderId, 'line', { lineId: line.id, from: line.status, to, actor, note })
  return u
}

export const lockOrder = async (tx: DbLike, id: string) => (await tx.select().from(orders).where(eq(orders.id, id)).for('update'))[0]

const PAID_CHAIN: readonly OrderStatus[] = ['PAID', 'FULFILLMENT_PENDING', 'FULFILLING', 'FULFILLMENT_FAILED', 'DELIVERED', 'REFUND_PENDING', 'DISPUTED']

/** Order state from its lines once paid (a dispute keeps DISPUTED until finance releases it). */
export async function recompute(tx: DbLike, orderId: string, actor: string | null) {
  const o = await lockOrder(tx, orderId)
  if (!o || !PAID_CHAIN.includes(o.status) || o.holdReason === 'dispute') return o
  const s = (await tx.select({ status: orderLines.status }).from(orderLines).where(eq(orderLines.orderId, orderId))).map((l) => l.status)
  const all = (...xs: LineStatus[]) => s.every((x) => xs.includes(x))
  const any = (...xs: LineStatus[]) => s.some((x) => xs.includes(x))
  const target: OrderStatus = all('refunded', 'cancelled')
    ? 'REFUNDED'
    : any('refund_pending')
      ? 'REFUND_PENDING'
      : any('failed')
        ? 'FULFILLMENT_FAILED'
        : all('delivered', 'refunded', 'cancelled')
          ? 'DELIVERED'
          : any('in_progress', 'delivered', 'refunded')
            ? 'FULFILLING'
            : 'FULFILLMENT_PENDING'
  return target !== o.status && canTransition(o.status, target) ? setStatus(tx, o, target, actor) : o
}

/** SMS texts (design «پیامک‌ها» events; KYC results are in kyc/service.ts). No code, national code, password or full amount detail beyond the refund sum. */
export const SMS_TEXT = {
  paid: (n: number) => `بیکسی‌شاپ: پرداخت سفارش ${n} تأیید شد. وضعیت هر ردیف را در حساب خود ببینید.`,
  delivered: (n: number, row: number, pkg: string) => `بیکسی‌شاپ: ردیف ${row} سفارش ${n} (${pkg}) انجام شد. جزئیات در حساب شما.`,
  followup: (n: number, row: number) => `بیکسی‌شاپ: ردیف ${row} سفارش ${n} نیازمند پیگیری است. همکاران ما در حال بررسی‌اند.`,
  refunded: (n: number, toman: string) => `بیکسی‌شاپ: ${toman} تومان برای سفارش ${n} به کیف پول شما برگشت.`,
}
export const tomanText = (irr: bigint) => (irr / 10n).toLocaleString('fa-IR')

/** In-app notification, written in the caller's transaction; the SMS goes out from this outbox after commit. */
export async function notify(tx: DbLike, userId: string, kind: string, body: string, orderId: string | null = null) {
  await tx.insert(notifications).values({ userId, kind, body, orderId })
}

/** SMS outbox job: tries before a row goes to the dead letter, and the wait before try n+1 (1, 2, 4, 8 minutes). */
export const SMS_MAX_ATTEMPTS = 5
export const smsBackoffMs = (attempts: number) => 60_000 * 2 ** Math.max(0, attempts - 1)
/** A claimed row that never reports back (process crash mid-send) is tried again after this lease. */
const SMS_LEASE_MS = 5 * 60_000

/**
 * Sends due SMS from the outbox (BIXY-07 background job): claimed with SKIP LOCKED under a lease, so parallel flushes
 * never send one twice; a failed send is retried with exponential backoff and, after SMS_MAX_ATTEMPTS, kept as a dead
 * letter (sms_dead_at) with an ops alert. A crash between send and commit can repeat one SMS (at-least-once).
 */
export async function flushNotifications(db: DbLike, sms: SmsProvider, now = new Date()) {
  const rows = await db.execute<{ id: string; user_id: string; kind: string; body: string; sms_attempts: number }>(sql`
    update notifications set sms_attempts = sms_attempts + 1, sms_next_at = ${new Date(now.getTime() + SMS_LEASE_MS).toISOString()}::timestamptz
    where id in (select id from notifications where sms_sent_at is null and sms_dead_at is null and (sms_next_at is null or sms_next_at <= ${now.toISOString()}::timestamptz)
      order by created_at limit 50 for update skip locked)
    returning id, user_id, kind, body, sms_attempts`)
  let sent = 0
  for (const r of rows.rows) {
    const [u] = await db.select({ phone: users.phoneE164 }).from(users).where(eq(users.id, r.user_id))
    try {
      if (u) await sms.send({ phoneE164: u.phone, template: r.kind, body: r.body, ref: r.id })
      await db.update(notifications).set({ smsSentAt: new Date(), smsNextAt: null, smsError: null }).where(eq(notifications.id, r.id))
      sent++
    } catch (err) {
      const dead = r.sms_attempts >= SMS_MAX_ATTEMPTS
      const error = (err instanceof Error ? err.name : 'Error').slice(0, 80) // never the message: it may echo the phone or body
      await db.update(notifications).set(dead ? { smsDeadAt: new Date(), smsNextAt: null, smsError: error } : { smsNextAt: new Date(now.getTime() + smsBackoffMs(r.sms_attempts)), smsError: error }).where(eq(notifications.id, r.id))
      if (dead) await raiseOpsAlert(db, { key: `sms_dead:${r.id}`, kind: 'sms_dead_letter', permission: 'settings', subjectType: 'notification', subjectId: r.id, text: `بیکسی‌شاپ: پیامک «${r.kind}» پس از ${SMS_MAX_ATTEMPTS} تلاش فرستاده نشد.` })
    }
  }
  return sent
}
// ---- cart ----------------------------------------------------------------------------------------------------

async function fieldDefsFor(db: DbLike, gameIds: string[]) {
  return gameIds.length ? db.select().from(orderFields).where(inArray(orderFields.gameId, gameIds)) : Promise.resolve([])
}

/** Checks one row's identifiers against the package's order fields (server side; «رمز» is never accepted). */
export async function checkLineFields(db: DbLike, pkg: { id: string; gameId: string; fulfillmentType: 'code' | 'player_topup' | 'manual' }, values: Record<string, string>) {
  const defs = await fieldDefsFor(db, [pkg.gameId])
  const r = checkOrderFields(defs, pkg.id, pkg.fulfillmentType, values)
  if (r.issues.length) throw new AppError('FIELDS_INVALID', { details: r.issues })
  return fieldsForPackage(defs, pkg.id, pkg.fulfillmentType)
    .filter((f) => r.values[f.key])
    .map((f) => ({ key: f.key, label: f.label, value: r.values[f.key]! }))
}

// ---- order creation, resume, close ------------------------------------------------------------------------------

const holdTtl = (cfg: Config) => cfg.QUOTE_TTL_SECONDS

/**
 * A payment started before the deadline keeps its order (and stock) this long after the attempt began, so a
 * pending or lost-callback payment is settled by reconciliation instead of expiring into a late refund.
 * Stock holds outlive the order deadline by the same grace; closing the order releases them.
 */
export const PAYMENT_GRACE_MS = 15 * 60_000

/** The order's live payment attempt still inside its grace, if any. */
export async function livePaymentInGrace(tx: DbLike, orderId: string, now: Date) {
  const [p] = await tx.select({ id: payments.id, createdAt: payments.createdAt }).from(payments).where(and(eq(payments.orderId, orderId), inArray(payments.status, [...LIVE_PAYMENT])))
  return p && p.createdAt.getTime() + PAYMENT_GRACE_MS > now.getTime() ? p : null
}

/** Holds stock for every line in one savepoint: all lines get their units or none (OUT_OF_STOCK). */
async function holdLines(tx: DbLike, lines: LineRow[], ttl: number, now: Date) {
  await tx.transaction(async (sp) => {
    for (const l of lines) {
      const h = await holdStock(sp, l.packageId, l.quantity, ttl + PAYMENT_GRACE_MS / 1000, now)
      await sp.update(orderLines).set({ holdId: h.holdId }).where(eq(orderLines.id, l.id))
    }
  })
}

/** Cancels or expires an unpaid order: stock back on sale, the KYC exposure voided, lines cancelled. */
export async function closeUnpaid(tx: DbLike, o: OrderRow, to: 'CANCELLED' | 'QUOTE_EXPIRED', actor: string | null, note: string, now = new Date()) {
  const u = await setStatus(tx, o, to, actor, note)
  const lines = await tx.select().from(orderLines).where(eq(orderLines.orderId, o.id))
  for (const l of lines) if (l.holdId) await releaseHold(tx, l.holdId)
  await tx.update(orderLines).set({ status: 'cancelled', updatedAt: now }).where(and(eq(orderLines.orderId, o.id), eq(orderLines.status, 'awaiting_payment')))
  await voidExposure(tx, o.quoteId, now)
  return u
}

/**
 * Checkout (PRD §3.3, BIXY-04 contract): in ONE transaction loadValidQuote → evaluateCheckout(commit) →
 * assertPaymentAllowed → holdStock. A gate that is not READY holds the order (KYC_REQUIRED / REVIEW_REQUIRED, no
 * stock, no exposure); the customer resumes it after verification. One order per quote (idempotent); a new order
 * supersedes the customer's other unpaid order unless a payment of it is in flight.
 */
export async function createOrder(db: Db, cfg: Config, userId: string, quoteId: string, ipHash: string | null = null, now = new Date()) {
  return db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${'bixyshop:order:' + userId}))`)
    const [existing] = await tx.select().from(orders).where(eq(orders.quoteId, quoteId))
    if (!existing) await assertCheckoutOpen(tx) // BIXY-07 emergency pause; a replayed checkout still returns its order
    if (existing) {
      if (existing.userId !== userId) throw new AppError('NOT_FOUND')
      return { order: existing, created: false }
    }
    const quote = await loadValidQuote(tx, cfg, quoteId, userId, now)
    const cart = await tx.select().from(cartLines).where(eq(cartLines.userId, userId)).orderBy(asc(cartLines.createdAt), asc(cartLines.id))
    const sum = new Map<string, number>()
    for (const c of cart) sum.set(c.packageId, (sum.get(c.packageId) ?? 0) + c.quantity)
    // The quote must price exactly the cart's rows (one quote line per package, rows add up).
    if (quote.lines.length !== sum.size || quote.lines.some((l) => sum.get(l.packageId) !== l.quantity)) throw new AppError('CONFLICT', { details: { reason: 'CART_CHANGED' } })
    const pkgs = await tx.select({ id: packages.id, gameId: packages.gameId, fulfillmentType: packages.fulfillmentType }).from(packages).where(inArray(packages.id, [...sum.keys()]))
    const rowFields: { key: string; label: string; value: string }[][] = []
    for (const c of cart) rowFields.push(await checkLineFields(tx, pkgs.find((p) => p.id === c.packageId)!, c.fields))

    const open = await tx.select().from(orders).where(and(eq(orders.userId, userId), inArray(orders.status, [...OPEN_UNPAID]))).for('update')
    for (const o of open) {
      const live = await tx.select({ id: payments.id }).from(payments).where(and(eq(payments.orderId, o.id), inArray(payments.status, [...LIVE_PAYMENT])))
      if (live.length) throw new AppError('CONFLICT', { details: { reason: 'PAYMENT_IN_PROGRESS', orderId: o.id } })
      await closeUnpaid(tx, o, 'CANCELLED', userId, 'superseded by a new checkout', now)
    }

    const decision = await evaluateCheckout(tx, userId, quote, { commit: true, now })
    let status: OrderStatus = 'PAYMENT_PENDING'
    try {
      assertPaymentAllowed(decision)
    } catch (e) {
      if (!(e instanceof AppError)) throw e
      status = e.errorCode === 'KYC_REVIEW_REQUIRED' ? 'REVIEW_REQUIRED' : 'KYC_REQUIRED'
    }
    const [o] = await tx
      .insert(orders)
      .values({
        userId,
        status,
        quoteId,
        kycEvaluationId: decision.id,
        requiredLevel: decision.requiredLevel,
        subtotalIrr: BigInt(quote.subtotalIrr),
        feesIrr: BigInt(quote.feesIrr),
        taxIrr: BigInt(quote.taxIrr),
        totalIrr: BigInt(quote.totalIrr),
        quoteSnapshot: quote as unknown as Record<string, unknown>,
        // A held order lives as long as its quote; a payable one as long as its stock hold.
        expiresAt: status === 'PAYMENT_PENDING' ? new Date(now.getTime() + holdTtl(cfg) * 1000) : new Date(quote.expiresAt),
        createdAt: now,
      })
      .returning()
    const lines = await tx
      .insert(orderLines)
      .values(
        cart.map((c, i) => {
          const ql = quote.lines.find((l) => l.packageId === c.packageId)!
          const unit = BigInt(ql.unitPriceIrr)
          return {
            orderId: o!.id,
            lineNo: i + 1,
            packageId: c.packageId,
            gameName: ql.gameName,
            label: ql.label,
            fulfillmentType: pkgs.find((p) => p.id === c.packageId)!.fulfillmentType,
            quantity: c.quantity,
            unitPriceIrr: unit,
            lineTotalIrr: unit * BigInt(c.quantity),
            skuPriceId: ql.skuPriceId,
            publicationId: ql.publicationId,
            ruleId: ql.ruleId,
            fxRateVersionId: ql.fxRateVersionId,
            fields: rowFields[i]!,
            cartLineId: c.id,
          }
        }),
      )
      .returning()
    await orderEvent(tx, o!.id, 'created', { to: 'QUOTED', actor: userId, metadata: { quoteId, evaluationId: decision.id } })
    await orderEvent(tx, o!.id, 'status', { from: 'QUOTED', to: status, actor: userId })
    if (status === 'PAYMENT_PENDING') await holdLines(tx, lines, holdTtl(cfg), now)
    await writeAudit(tx, {
      actorUserId: userId,
      ipHash,
      action: 'order.create',
      targetType: 'order',
      targetId: o!.id,
      metadata: { number: o!.number, status, totalIrr: o!.totalIrr.toString(), quoteId, evaluationId: decision.id, ruleSetVersion: decision.ruleSetVersion },
    })
    return { order: o!, created: true }
  })
}

/** Re-runs the gate on a held order (after a level or exception change). Never pays; holds stock when READY. */
export async function resumeOrder(db: Db, cfg: Config, orderId: string, now = new Date()) {
  return db.transaction(async (tx) => {
    const o = await lockOrder(tx, orderId)
    if (!o) throw new AppError('NOT_FOUND')
    if (!KYC_HELD.includes(o.status)) return o
    if (o.expiresAt && o.expiresAt <= now) return closeUnpaid(tx, o, 'QUOTE_EXPIRED', null, 'quote expired while held', now)
    let quote
    try {
      quote = await loadValidQuote(tx, cfg, o.quoteId, o.userId, now)
    } catch (e) {
      if (e instanceof AppError && e.errorCode === 'QUOTE_EXPIRED') return closeUnpaid(tx, o, 'QUOTE_EXPIRED', null, 'quote expired while held', now)
      throw e
    }
    const decision = await evaluateCheckout(tx, o.userId, quote, { commit: true, now })
    const patch = { kycEvaluationId: decision.id, requiredLevel: decision.requiredLevel }
    try {
      assertPaymentAllowed(decision)
    } catch (e) {
      if (!(e instanceof AppError)) throw e
      return setStatus(tx, o, e.errorCode === 'KYC_REVIEW_REQUIRED' ? 'REVIEW_REQUIRED' : 'KYC_REQUIRED', null, 'gate re-checked', patch)
    }
    await holdLines(tx, await tx.select().from(orderLines).where(eq(orderLines.orderId, o.id)), holdTtl(cfg), now)
    return setStatus(tx, o, 'PAYMENT_PENDING', null, 'gate passed', { ...patch, expiresAt: new Date(now.getTime() + holdTtl(cfg) * 1000) })
  })
}

/** After a level, exception or verification decision: re-run the gate on the customer's held orders. */
export async function recheckHeldOrders(db: Db, cfg: Config, userId: string) {
  const held = await db.select({ id: orders.id }).from(orders).where(and(eq(orders.userId, userId), inArray(orders.status, [...KYC_HELD])))
  for (const h of held) await resumeOrder(db, cfg, h.id).catch(() => null) // the customer can still resume it by hand
}

// ---- paid: consume stock, queue lines, deliver codes ------------------------------------------------------------

/** Consumes the order's holds (savepoint). Null when any hold is gone (expired and released): stock is not ours. */
export async function consumeHolds(tx: DbLike, lines: LineRow[]) {
  try {
    return await tx.transaction(async (sp) => {
      const emptied = new Set<string>()
      for (const l of lines) {
        if (!l.holdId) throw new Error('no hold')
        const rows = await sp
          .update(inventoryHolds)
          .set({ status: 'consumed' })
          .where(and(eq(inventoryHolds.holdId, l.holdId), eq(inventoryHolds.status, 'held')))
          .returning({ batchId: inventoryHolds.batchId, quantity: inventoryHolds.quantity })
        if (rows.reduce((s, r) => s + r.quantity, 0) !== l.quantity) throw new Error('hold gone')
        for (const r of rows) {
          const [b] = await sp
            .update(supplierBatches)
            .set({ unitsReserved: sql`${supplierBatches.unitsReserved} - ${r.quantity}` })
            .where(eq(supplierBatches.id, r.batchId))
            .returning({ packageId: supplierBatches.packageId, available: supplierBatches.unitsAvailable, reserved: supplierBatches.unitsReserved })
          if (b && b.available + b.reserved === 0) emptied.add(b.packageId)
        }
      }
      return emptied
    })
  } catch {
    return null
  }
}

/** The verified payment's order: PAID → lines queued → FULFILLMENT_PENDING; codes go out at once (unless held). */
export async function markPaid(tx: DbLike, o: OrderRow, emptied: Set<string>, payer: { mismatch: boolean; walletRisk?: boolean }, now = new Date()) {
  let u = await setStatus(tx, o, 'PAID', null, 'payment verified', { paidAt: now })
  const lines = await tx.select().from(orderLines).where(eq(orderLines.orderId, o.id))
  const eta = new Map((await tx.select({ id: packages.id, eta: packages.etaMinutes }).from(packages).where(inArray(packages.id, lines.map((l) => l.packageId)))).map((p) => [p.id, p.eta]))
  for (const l of lines) await tx.update(orderLines).set({ status: 'queued', etaAt: new Date(now.getTime() + (eta.get(l.packageId) ?? 60) * 60_000), updatedAt: now }).where(eq(orderLines.id, l.id))
  const cartIds = lines.map((l) => l.cartLineId).filter((x): x is string => !!x)
  if (cartIds.length) await tx.delete(cartLines).where(inArray(cartLines.id, cartIds))
  // BIXY-03 obligation: a sale that empties a batch re-prices BULK_COST packages.
  for (const pkgId of emptied) await repriceIfCostBased(tx, pkgId, null)
  if (payer.mismatch) {
    await raiseFlag(tx, o.userId, 'payer_mismatch', `کارت پرداخت سفارش ${o.number} به موبایل دیگری تعلق دارد`, null)
    await orderEvent(tx, o.id, 'risk.payer_mismatch', { visible: false })
    u = (await tx.update(orders).set({ holdReason: 'payer_mismatch' }).where(eq(orders.id, o.id)).returning())[0]!
  }
  if (payer.walletRisk && !u.holdReason) {
    // Wallet money of a customer with an open payer-mismatch or chargeback flag: a risk reviewer releases it first,
    // so a top-up with someone else's card never becomes goods without the check a card payment gets.
    await orderEvent(tx, o.id, 'risk.wallet', { visible: false })
    u = (await tx.update(orders).set({ holdReason: 'wallet_risk' }).where(eq(orders.id, o.id)).returning())[0]!
  }
  u = await setStatus(tx, u, 'FULFILLMENT_PENDING', null)
  await notify(tx, o.userId, 'order_paid', SMS_TEXT.paid(o.number), o.id)
  await autoDeliverCodes(tx, o.id, now)
  return recompute(tx, o.id, null)
}

/** Fulfilment may run only on a paid, un-held order whose customer still has the KYC level it was paid under. */
export async function assertFulfilable(tx: DbLike, o: OrderRow) {
  if (o.holdReason) throw new AppError('CONFLICT', { details: { reason: 'ORDER_HELD', holdReason: o.holdReason } })
  if (!['FULFILLMENT_PENDING', 'FULFILLING', 'FULFILLMENT_FAILED', 'REFUND_PENDING', 'DELIVERED'].includes(o.status)) throw new AppError('CONFLICT', { details: { reason: 'ORDER_STATE', status: o.status } })
  const level = await customerLevel(tx, o.userId)
  if (level < o.requiredLevel) throw new AppError('KYC_REQUIRED', { details: { requiredLevel: o.requiredLevel, currentLevel: level } })
}

/** Code lines: the held vault rows become this line's delivery (one delivery per line, one line per unit). */
export async function autoDeliverCodes(tx: DbLike, orderId: string, now = new Date()) {
  const o = await lockOrder(tx, orderId)
  try {
    await assertFulfilable(tx, o!)
  } catch {
    await orderEvent(tx, orderId, 'fulfilment.held', { visible: false, note: o!.holdReason ?? 'kyc or state' })
    return 0
  }
  const lines = await tx.select().from(orderLines).where(and(eq(orderLines.orderId, orderId), eq(orderLines.fulfillmentType, 'code'), eq(orderLines.status, 'queued')))
  let delivered = 0
  for (const l of lines) {
    // Savepoint per line: a vault out of step fails this line only; the payment stays recorded as paid.
    const ok = await tx
      .transaction(async (sp) => {
        const units = await sp
          .update(inventoryUnits)
          .set({ status: 'delivered', updatedAt: now })
          .where(and(eq(inventoryUnits.holdId, l.holdId!), eq(inventoryUnits.status, 'reserved')))
          .returning({ id: inventoryUnits.id })
        if (units.length !== l.quantity) throw new Error('code vault out of step with the order line')
        await sp.insert(deliveries).values({ lineId: l.id, kind: 'code', unitIds: units.map((u) => u.id), evidence: { method: 'vault', units: units.length }, deliveredBy: null })
        await setLine(sp, l, ['queued'], 'delivered', null)
        return true
      })
      .catch(() => false)
    if (ok) {
      delivered++
      await notify(tx, o!.userId, 'line_delivered', SMS_TEXT.delivered(o!.number, l.lineNo, l.label), orderId)
      continue
    }
    await setLine(tx, l, ['queued'], 'failed', null, { lastError: 'CODE_VAULT_MISMATCH' })
    await orderEvent(tx, orderId, 'incident.code_delivery_failed', { lineId: l.id, visible: false, note: 'code vault out of step with the order line; refund or replace' })
    await writeAudit(tx, { action: 'fulfillment.code_failed', targetType: 'order_line', targetId: l.id, metadata: { orderId, lineNo: l.lineNo } })
    await notify(tx, o!.userId, 'line_followup', SMS_TEXT.followup(o!.number, l.lineNo), orderId)
  }
  return delivered
}

// ---- sweeper ----------------------------------------------------------------------------------------------------

/**
 * Every minute (server.ts): expired holds back on sale, unpaid orders past their deadline expire (exposure voided),
 * the paid-not-delivered alarm, and the SMS outbox. Payment reconciliation runs from the payments module.
 */
export async function sweepOrders(db: Db, sms: SmsProvider, now = new Date()) {
  const due = await db.select({ id: orders.id }).from(orders).where(and(inArray(orders.status, [...OPEN_UNPAID]), lte(orders.expiresAt, now))).limit(100)
  let expired = 0
  for (const d of due)
    await db.transaction(async (tx) => {
      const o = await lockOrder(tx, d.id)
      if (!o || !OPEN_UNPAID.includes(o.status) || !o.expiresAt || o.expiresAt > now) return
      const live = await livePaymentInGrace(tx, o.id, now)
      if (live) {
        await tx.update(orders).set({ expiresAt: new Date(live.createdAt.getTime() + PAYMENT_GRACE_MS), updatedAt: now }).where(eq(orders.id, o.id))
        await orderEvent(tx, o.id, 'payment.grace', { visible: false, metadata: { paymentId: live.id } })
        return
      }
      await closeUnpaid(tx, o, 'QUOTE_EXPIRED', null, 'payment deadline passed', now)
      expired++
    })
  const released = await releaseExpiredHolds(db, now)
  const late = await db
    .update(orderLines)
    .set({ alertedAt: now })
    .where(and(inArray(orderLines.status, ['queued', 'in_progress']), isNull(orderLines.alertedAt), lte(orderLines.etaAt, new Date(now.getTime() - OVERDUE_GRACE_MS))))
    .returning({ id: orderLines.id, orderId: orderLines.orderId, lineNo: orderLines.lineNo })
  for (const l of late) {
    await orderEvent(db, l.orderId, 'incident.overdue', { lineId: l.id, visible: false, note: 'paid but not delivered past the ETA' })
    await writeAudit(db, { action: 'fulfillment.overdue', targetType: 'order_line', targetId: l.id, metadata: { orderId: l.orderId, lineNo: l.lineNo } })
  }
  const sent = await flushNotifications(db, sms)
  return { expired, released, overdue: late.length, sent }
}

