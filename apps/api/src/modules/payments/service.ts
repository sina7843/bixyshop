// BIXY-05 payments (PRD §4.1): server-side payment creation, server-to-server verification as the only proof,
// idempotent callbacks and reconciliation. A browser redirect never moves an order; only a verified `paid` result
// with the expected amount, currency and merchant reference does, and only once.
import { and, asc, count, eq, inArray, lte } from 'drizzle-orm'
import { KYC_HELD, LIVE_PAYMENT, type KycDecision } from '@bixyshop/shared'
import type { Config } from '../../config'
import type { Db, DbLike } from '../../db/client'
import { kycEvaluations, orderLines, paymentEvents, payments, refunds, users } from '../../db/schema'
import { AppError } from '../../core/errors'
import { writeAudit } from '../../core/audit'
import { assertPaymentAllowed, raiseFlag } from '../kyc/service'
import { closeUnpaid, consumeHolds, livePaymentInGrace, lockOrder, markPaid, orderEvent, setStatus, type OrderRow } from '../orders/service'
import type { PaymentProvider, VerifyResult } from './provider'

export type PaymentRow = typeof payments.$inferSelect
const FINAL = ['paid', 'failed', 'expired'] as const
const isFinal = (s: string) => (FINAL as readonly string[]).includes(s)

/** Only the mock runs outside production; a live adapter needs LIVE_PAYMENT_ENABLED, which config refuses today. */
export const paymentsUsable = (cfg: Config, provider: PaymentProvider) => (provider.name === 'mock' ? cfg.NODE_ENV !== 'production' : cfg.LIVE_PAYMENT_ENABLED)

/**
 * Starts (or returns the live) payment attempt of the customer's payable order. The stored KYC gate decision must
 * allow payment (fail closed); the attempt's amount is the order total, fixed at checkout.
 */
export async function startPayment(db: Db, cfg: Config, provider: PaymentProvider, orderId: string, userId: string, now = new Date()) {
  if (!paymentsUsable(cfg, provider)) throw new AppError('PAYMENT_UNAVAILABLE')
  const r = await db.transaction(async (tx) => {
    const o = await lockOrder(tx, orderId)
    if (!o || o.userId !== userId) throw new AppError('NOT_FOUND')
    // Past the deadline only a live attempt inside its grace survives (the sweeper extends the order for it).
    if ((o.status === 'PAYMENT_PENDING' || o.status === 'PAYMENT_FAILED') && o.expiresAt && o.expiresAt <= now && !(await livePaymentInGrace(tx, o.id, now))) {
      await closeUnpaid(tx, o, 'QUOTE_EXPIRED', null, 'payment deadline passed', now)
      return { expired: true as const, order: o }
    }
    // KYC before payment (PRD §4.2 default): a held order, or a stored gate decision that is not READY, never pays.
    if (KYC_HELD.includes(o.status)) throw new AppError(o.status === 'REVIEW_REQUIRED' ? 'KYC_REVIEW_REQUIRED' : 'KYC_REQUIRED', { details: { orderId: o.id, requiredLevel: o.requiredLevel } })
    if (o.status !== 'PAYMENT_PENDING' && o.status !== 'PAYMENT_FAILED') throw new AppError('CONFLICT', { details: { reason: 'ORDER_STATE', status: o.status } })
    const [ev] = await tx.select().from(kycEvaluations).where(eq(kycEvaluations.id, o.kycEvaluationId))
    if (!ev) throw new AppError('KYC_REQUIRED', { details: { orderId: o.id } })
    assertPaymentAllowed({ ...(ev.decision as unknown as KycDecision), id: ev.id })
    const [live] = await tx.select().from(payments).where(and(eq(payments.orderId, o.id), inArray(payments.status, [...LIVE_PAYMENT])))
    if (live) return { payment: live, order: o }
    if (o.status === 'PAYMENT_FAILED') await setStatus(tx, o, 'PAYMENT_PENDING', userId, 'payment retried')
    const [{ n }] = (await tx.select({ n: count() }).from(payments).where(eq(payments.orderId, o.id))) as [{ n: number }]
    const [p] = await tx.insert(payments).values({ orderId: o.id, provider: provider.name, amountIrr: o.totalIrr, merchantRef: `BX${o.number}-${n + 1}` }).returning()
    await orderEvent(tx, o.id, 'payment.started', { actor: userId, metadata: { paymentId: p!.id } })
    return { payment: p!, order: o }
  })
  if ('expired' in r) throw new AppError('QUOTE_EXPIRED', { details: { orderId } })
  let p = r.payment
  if (!p.authority) {
    try {
      const created = await provider.create({ merchantRef: p.merchantRef, amountIrr: p.amountIrr, description: `سفارش ${r.order.number}`, expiresAt: r.order.expiresAt! })
      ;[p] = await db.update(payments).set({ authority: created.authority, updatedAt: new Date() }).where(eq(payments.id, p.id)).returning()
      await db.insert(paymentEvents).values({ paymentId: p!.id, provider: provider.name, kind: 'create', result: 'ok', detail: { authority: created.authority } })
      return { payment: p!, redirectUrl: created.redirectUrl }
    } catch {
      await db.update(payments).set({ status: 'failed', failureReason: 'CREATE_FAILED', updatedAt: new Date() }).where(eq(payments.id, p.id))
      throw new AppError('PAYMENT_UNAVAILABLE')
    }
  }
  return { payment: p, redirectUrl: `/payment/gateway?authority=${p.authority}` }
}

/** A verified payment that no longer has a payable order (expired, cancelled, already paid): back to the customer. */
async function lateRefund(tx: DbLike, o: OrderRow, p: PaymentRow) {
  await tx.insert(refunds).values({ orderId: o.id, paymentId: p.id, amountIrr: p.amountIrr, reason: 'late_or_duplicate_payment', requestedBy: null }).onConflictDoNothing()
  await orderEvent(tx, o.id, 'payment.late', { note: 'پرداخت پس از پایان مهلت یا تکراری؛ برگشت وجه در انتظار تأیید مالی', metadata: { paymentId: p.id } })
  await writeAudit(tx, { action: 'payment.late', targetType: 'payment', targetId: p.id, metadata: { orderId: o.id, status: o.status, amountIrr: p.amountIrr.toString() } })
}

/**
 * Applies the provider's server-to-server answer. Verification runs outside the transaction; the payment row is
 * then locked and re-read, so concurrent callbacks, reconciliations and rechecks apply once and the rest are inert.
 */
export async function applyVerification(db: Db, provider: PaymentProvider, paymentId: string, source: 'callback' | 'reconcile' | 'recheck', actor: string | null = null, now = new Date()) {
  const [p0] = await db.select().from(payments).where(eq(payments.id, paymentId))
  if (!p0 || isFinal(p0.status) || !p0.authority) return p0 ?? null
  let res: VerifyResult
  try {
    res = await provider.verify({ authority: p0.authority, amountIrr: p0.amountIrr, merchantRef: p0.merchantRef })
  } catch {
    res = { status: 'unknown' }
  }
  return db.transaction(async (tx) => {
    const [p] = await tx.select().from(payments).where(eq(payments.id, paymentId)).for('update')
    if (!p || isFinal(p.status)) return p ?? null
    await tx.insert(paymentEvents).values({
      paymentId: p.id,
      provider: p.provider,
      kind: source === 'reconcile' ? 'reconcile' : 'verify',
      result: res.status,
      actorUserId: actor,
      detail: { source, providerTxnId: res.providerTxnId ?? null, amountIrr: res.amountIrr?.toString() ?? null, currency: res.currency ?? null, merchantRef: res.merchantRef ?? null, before: p.status },
    })
    const set = (patch: Partial<PaymentRow>) => tx.update(payments).set({ ...patch, updatedAt: now }).where(eq(payments.id, p.id)).returning()
    if (res.status === 'pending' || res.status === 'unknown') return (await set({ status: res.status }))[0]!

    const o = await lockOrder(tx, p.orderId)
    if (res.status === 'paid') {
      if (res.amountIrr !== p.amountIrr || res.currency !== 'IRR' || res.merchantRef !== p.merchantRef) {
        const [u] = await set({ status: 'failed', failureReason: 'VERIFY_MISMATCH' })
        await orderEvent(tx, o!.id, 'incident.payment_mismatch', { visible: false, metadata: { paymentId: p.id } })
        await writeAudit(tx, { action: 'payment.mismatch', targetType: 'payment', targetId: p.id, metadata: { orderId: o!.id, expectedIrr: p.amountIrr.toString(), reportedIrr: res.amountIrr?.toString() ?? null } })
        if (o!.status === 'PAYMENT_PENDING') await setStatus(tx, o!, 'PAYMENT_FAILED', null, 'verification mismatch')
        return u!
      }
      const [u] = await set({ status: 'paid', providerTxnId: res.providerTxnId ?? null, feeIrr: res.feeIrr ?? null, verifiedAt: now })
      await writeAudit(tx, { action: 'payment.verified', targetType: 'payment', targetId: p.id, metadata: { orderId: o!.id, source, amountIrr: p.amountIrr.toString(), providerTxnId: res.providerTxnId ?? null } })
      const emptied = o!.status === 'PAYMENT_PENDING' ? await consumeHolds(tx, await tx.select().from(orderLines).where(eq(orderLines.orderId, o!.id))) : null
      if (!emptied) {
        await lateRefund(tx, o!, p)
        return u!
      }
      const [buyer] = await tx.select({ phone: users.phoneE164 }).from(users).where(eq(users.id, o!.userId))
      await markPaid(tx, o!, emptied, { mismatch: !!res.payerMobile && res.payerMobile !== buyer!.phone }, now)
      return u!
    }
    const [u] = await set({ status: res.status, failureReason: res.status === 'expired' ? 'EXPIRED' : 'DECLINED' })
    if (o!.status === 'PAYMENT_PENDING') await setStatus(tx, o!, 'PAYMENT_FAILED', null, `payment ${res.status}`)
    return u!
  })
}

/** Reconciliation (every minute): live attempts older than a minute are verified with the provider again. */
export async function reconcilePayments(db: Db, provider: PaymentProvider, now = new Date()) {
  const stale = await db
    .select({ id: payments.id })
    .from(payments)
    .where(and(inArray(payments.status, [...LIVE_PAYMENT]), lte(payments.updatedAt, new Date(now.getTime() - 60_000))))
    .orderBy(asc(payments.updatedAt)) // oldest answer first, so a backlog over 50 never starves
    .limit(50)
  for (const s of stale) await applyVerification(db, provider, s.id, 'reconcile', null, now)
  return stale.length
}

/** Chargeback or a reported dispute (PRD §4.2): fulfilment pauses, staff are alerted, the customer gets a flag. */
export async function openDispute(tx: DbLike, orderId: string, actor: string | null, reason: string) {
  const o = await lockOrder(tx, orderId)
  if (!o) throw new AppError('NOT_FOUND')
  if (!['PAID', 'FULFILLMENT_PENDING', 'FULFILLING', 'FULFILLMENT_FAILED', 'DELIVERED', 'COMPLETED', 'REFUND_PENDING'].includes(o.status)) throw new AppError('CONFLICT', { details: { reason: 'ORDER_STATE', status: o.status } })
  const u = await setStatus(tx, o, 'DISPUTED', actor, reason, { holdReason: 'dispute' })
  await raiseFlag(tx, o.userId, 'chargeback', `اعتراض بانکی سفارش ${o.number}`, actor)
  await writeAudit(tx, { actorUserId: actor, action: 'order.dispute.open', targetType: 'order', targetId: o.id, metadata: { number: o.number, reason } })
  return u
}

