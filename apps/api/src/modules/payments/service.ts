// BIXY-05 payments (PRD §4.1): server-side payment creation, server-to-server verification as the only proof,
// idempotent callbacks and reconciliation. A browser redirect never moves an order; only a verified `paid` result
// with the expected amount, currency and merchant reference does, and only once.
import { randomUUID } from 'node:crypto'
import { and, asc, count, desc, eq, inArray, isNull, lte } from 'drizzle-orm'
import { KYC_HELD, LIVE_PAYMENT, type KycDecision, type PaymentMethod } from '@bixyshop/shared'
import type { Config } from '../../config'
import type { Db, DbLike } from '../../db/client'
import { kycEvaluations, orderLines, paymentEvents, payments, refunds, riskFlags, users } from '../../db/schema'
import { AppError } from '../../core/errors'
import { writeAudit } from '../../core/audit'
import { assertPaymentAllowed, raiseFlag } from '../kyc/service'
import { closeUnpaid, consumeHolds, livePaymentInGrace, lockOrder, markPaid, orderEvent, setStatus, tomanText, type OrderRow } from '../orders/service'
import { walletBalance, walletPolicy, walletPost } from '../fulfillment/service'
import { raiseOpsAlert } from '../ops/service'
import type { PaymentProvider, VerifyResult } from './provider'

export type PaymentRow = typeof payments.$inferSelect
const FINAL = ['paid', 'failed', 'expired'] as const
const isFinal = (s: string) => (FINAL as readonly string[]).includes(s)

/** Only the mock runs outside production; a live adapter needs LIVE_PAYMENT_ENABLED, which config refuses today. */
export const paymentsUsable = (cfg: Config, provider: PaymentProvider) => (provider.name === 'mock' ? cfg.NODE_ENV !== 'production' : cfg.LIVE_PAYMENT_ENABLED)

/** Registers an attempt at the provider and stores its authority; the browser then goes to the bank page. */
async function openAtProvider(db: Db, provider: PaymentProvider, p: PaymentRow, description: string, expiresAt: Date) {
  try {
    const created = await provider.create({ merchantRef: p.merchantRef, amountIrr: p.amountIrr, description, expiresAt })
    const [u] = await db.update(payments).set({ authority: created.authority, updatedAt: new Date() }).where(eq(payments.id, p.id)).returning()
    await db.insert(paymentEvents).values({ paymentId: p.id, provider: provider.name, kind: 'create', result: 'ok', detail: { authority: created.authority } })
    return { payment: u!, redirectUrl: created.redirectUrl }
  } catch {
    await db.update(payments).set({ status: 'failed', failureReason: 'CREATE_FAILED', updatedAt: new Date() }).where(eq(payments.id, p.id))
    throw new AppError('PAYMENT_UNAVAILABLE')
  }
}

/** Wallet money is held back from delivery while the customer has one of these risk flags open. */
async function walletRisk(tx: DbLike, userId: string) {
  const open = await tx.select({ id: riskFlags.id }).from(riskFlags).where(and(eq(riskFlags.userId, userId), inArray(riskFlags.kind, ['payer_mismatch', 'chargeback']), isNull(riskFlags.resolvedAt)))
  return open.length > 0
}

/**
 * Takes the stock and the wallet share of a verified payment together, or neither (savepoint). Null when the hold is
 * gone or the wallet no longer covers the share: the order cannot be settled with this payment.
 */
async function settleOrder(tx: DbLike, o: OrderRow, p: PaymentRow): Promise<Set<string> | null> {
  const lines = await tx.select().from(orderLines).where(eq(orderLines.orderId, o.id))
  const noStock = new Error('stock hold gone')
  try {
    return await tx.transaction(async (sp) => {
      const emptied = await consumeHolds(sp, lines)
      if (!emptied) throw noStock
      if (p.walletIrr > 0n) await walletPost(sp, o.userId, -p.walletIrr, { kind: 'payment', paymentId: p.id, orderId: o.id, reason: `سفارش ${o.number}` })
      return emptied
    })
  } catch (e) {
    if (e === noStock || (e instanceof AppError && e.errorCode === 'WALLET_INSUFFICIENT')) return null
    throw e
  }
}

/**
 * Starts (or returns the live) payment attempt of the customer's payable order. The stored KYC gate decision must
 * allow payment (fail closed); the total is the order total, fixed at checkout, split by `method`:
 * - `gateway`: all of it at the bank; `wallet`: all of it from the wallet, settled here in one transaction;
 * - `mixed`: the wallet first, the rest at the bank. The share is only written on the attempt; it leaves the wallet
 *   when the bank payment is verified, so a failed, expired or forgotten attempt has nothing to give back.
 * An unpaid order is the customer's only open one and has one live attempt, so nothing else can spend the share meanwhile.
 */
export async function startPayment(db: Db, cfg: Config, provider: PaymentProvider, orderId: string, userId: string, method?: PaymentMethod, now = new Date()) {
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
    const [last] = await tx.select().from(payments).where(eq(payments.orderId, o.id)).orderBy(desc(payments.createdAt)).limit(1)
    const balance = await walletBalance(tx, userId)
    const least = (...xs: bigint[]) => xs.reduce((a, b) => (b < a ? b : a))
    // A plain retry keeps the split the customer chose, never a bigger wallet share than they saw.
    const share = method === 'gateway' ? 0n : method ? least(balance, o.totalIrr) : least(balance, last?.walletIrr ?? 0n)
    if (method === 'wallet' && share < o.totalIrr) throw new AppError('WALLET_INSUFFICIENT')
    if (live) {
      // The customer may still pay at the bank: another method waits until that attempt has an answer.
      if (method && (share === o.totalIrr || share > 0n !== live.walletIrr > 0n)) throw new AppError('CONFLICT', { details: { reason: 'PAYMENT_IN_PROGRESS', orderId: o.id } })
      return { payment: live, order: o }
    }
    const payable = o.status === 'PAYMENT_FAILED' ? await setStatus(tx, o, 'PAYMENT_PENDING', userId, 'payment retried') : o
    const [{ n }] = (await tx.select({ n: count() }).from(payments).where(eq(payments.orderId, o.id))) as [{ n: number }]
    const fromWallet = share === o.totalIrr
    const [p] = await tx
      .insert(payments)
      .values({ orderId: o.id, provider: fromWallet ? 'wallet' : provider.name, amountIrr: o.totalIrr - share, walletIrr: share, merchantRef: `BX${o.number}-${n + 1}`, ...(fromWallet ? { status: 'paid' as const, verifiedAt: now } : {}) })
      .returning()
    await orderEvent(tx, o.id, 'payment.started', { actor: userId, metadata: { paymentId: p!.id, walletIrr: share.toString() } })
    if (!fromWallet) return { payment: p!, order: o }
    // No bank involved: stock, wallet, order and payment settle together or not at all.
    const emptied = await settleOrder(tx, payable, p!)
    if (!emptied) throw new AppError((await walletBalance(tx, userId)) < share ? 'WALLET_INSUFFICIENT' : 'QUOTE_EXPIRED', { details: { orderId: o.id } })
    await writeAudit(tx, { actorUserId: userId, action: 'payment.wallet', targetType: 'payment', targetId: p!.id, metadata: { orderId: o.id, walletIrr: share.toString() } })
    await markPaid(tx, payable, emptied, { mismatch: false, walletRisk: await walletRisk(tx, userId) }, now)
    return { payment: p!, order: o }
  })
  if ('expired' in r) throw new AppError('QUOTE_EXPIRED', { details: { orderId } })
  const p = r.payment
  if (p.status === 'paid') return { payment: p, redirectUrl: `/payment/result?payment=${p.id}` }
  if (!p.authority) return openAtProvider(db, provider, p, `سفارش ${r.order.number}`, r.order.expiresAt!)
  return { payment: p, redirectUrl: `/payment/gateway?authority=${p.authority}` }
}

/** Time to finish a top-up on the bank page. */
const TOPUP_TTL_MS = 15 * 60_000

/** Wallet top-up: a payment attempt without an order. The wallet is credited only by its verified payment. */
export async function startTopup(db: Db, cfg: Config, provider: PaymentProvider, userId: string, amountIrr: bigint, now = new Date()) {
  if (!paymentsUsable(cfg, provider)) throw new AppError('PAYMENT_UNAVAILABLE')
  const { topupMinIrr, topupMaxIrr } = await walletPolicy(db)
  if (amountIrr < BigInt(topupMinIrr) || (topupMaxIrr && amountIrr > BigInt(topupMaxIrr))) throw new AppError('VALIDATION_FAILED', { details: [{ path: 'amountIrr', code: 'range', message: `between ${topupMinIrr} and ${topupMaxIrr ?? 'any'} IRR` }] })
  const [p] = await db.insert(payments).values({ topupUserId: userId, provider: provider.name, amountIrr, merchantRef: `BXW-${randomUUID().slice(0, 13)}` }).returning()
  return openAtProvider(db, provider, p!, 'شارژ کیف پول', new Date(now.getTime() + TOPUP_TTL_MS))
}

/** A verified, mismatching or failed top-up (the payment row is locked by the caller). */
async function settleTopup(tx: DbLike, p: PaymentRow, res: VerifyResult, matches: boolean, set: (patch: Partial<PaymentRow>) => Promise<PaymentRow[]>, now: Date) {
  const userId = p.topupUserId!
  if (res.status !== 'paid') return (await set({ status: res.status, failureReason: res.status === 'expired' ? 'EXPIRED' : 'DECLINED' }))[0]!
  if (!matches) {
    const [u] = await set({ status: 'failed', failureReason: 'VERIFY_MISMATCH' })
    await writeAudit(tx, { action: 'payment.mismatch', targetType: 'payment', targetId: p.id, metadata: { topup: true, expectedIrr: p.amountIrr.toString(), reportedIrr: res.amountIrr?.toString() ?? null } })
    await raiseOpsAlert(tx, { key: `topup_mismatch:${p.id}`, kind: 'payment_incident', severity: 'critical', permission: 'finance', subjectType: 'payment', subjectId: p.id, text: `بیکسی‌شاپ: مبلغ شارژ کیف پول ${p.merchantRef} با پاسخ درگاه جور نیست؛ کیف پول شارژ نشد.` })
    return u!
  }
  const [u] = await set({ status: 'paid', providerTxnId: res.providerTxnId ?? null, feeIrr: res.feeIrr ?? null, verifiedAt: now })
  await walletPost(tx, userId, p.amountIrr, { kind: 'topup', paymentId: p.id, reason: p.merchantRef })
  await writeAudit(tx, { action: 'payment.verified', targetType: 'payment', targetId: p.id, metadata: { topup: true, amountIrr: p.amountIrr.toString(), providerTxnId: res.providerTxnId ?? null } })
  const [owner] = await tx.select({ phone: users.phoneE164 }).from(users).where(eq(users.id, userId))
  if (res.payerMobile && res.payerMobile !== owner!.phone) await raiseFlag(tx, userId, 'payer_mismatch', `کارت شارژ کیف پول ${p.merchantRef} به موبایل دیگری تعلق دارد`, null)
  return u!
}

/** The bank took a top-up back. The wallet is left as it is; finance is alerted and wallet orders wait for a reviewer. */
export async function topupChargeback(tx: DbLike, p: PaymentRow) {
  await raiseFlag(tx, p.topupUserId!, 'chargeback', `اعتراض بانکی شارژ کیف پول ${p.merchantRef}`, null)
  await writeAudit(tx, { action: 'wallet.topup.chargeback', targetType: 'payment', targetId: p.id, metadata: { amountIrr: p.amountIrr.toString() } })
  await raiseOpsAlert(tx, { key: `topup_chargeback:${p.id}`, kind: 'payment_incident', severity: 'critical', permission: 'finance', subjectType: 'payment', subjectId: p.id, text: `بیکسی‌شاپ: شارژ کیف پول ${p.merchantRef} (${tomanText(p.amountIrr)} تومان) اعتراض بانکی خورد؛ موجودی کیف پول مشتری را بررسی کنید.` })
}

/** A verified payment that no longer has a payable order (expired, cancelled, already paid): the bank's part goes back to the customer; the wallet share was never taken. */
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

    const matches = res.amountIrr === p.amountIrr && res.currency === 'IRR' && res.merchantRef === p.merchantRef
    if (!p.orderId) return settleTopup(tx, p, res, matches, set, now)
    const o = await lockOrder(tx, p.orderId)
    if (res.status === 'paid') {
      if (!matches) {
        const [u] = await set({ status: 'failed', failureReason: 'VERIFY_MISMATCH' })
        await orderEvent(tx, o!.id, 'incident.payment_mismatch', { visible: false, metadata: { paymentId: p.id } })
        await writeAudit(tx, { action: 'payment.mismatch', targetType: 'payment', targetId: p.id, metadata: { orderId: o!.id, expectedIrr: p.amountIrr.toString(), reportedIrr: res.amountIrr?.toString() ?? null } })
        if (o!.status === 'PAYMENT_PENDING') await setStatus(tx, o!, 'PAYMENT_FAILED', null, 'verification mismatch')
        return u!
      }
      const [u] = await set({ status: 'paid', providerTxnId: res.providerTxnId ?? null, feeIrr: res.feeIrr ?? null, verifiedAt: now })
      await writeAudit(tx, { action: 'payment.verified', targetType: 'payment', targetId: p.id, metadata: { orderId: o!.id, source, amountIrr: p.amountIrr.toString(), walletIrr: p.walletIrr.toString(), providerTxnId: res.providerTxnId ?? null } })
      const emptied = o!.status === 'PAYMENT_PENDING' ? await settleOrder(tx, o!, p) : null
      if (!emptied) {
        await lateRefund(tx, o!, p)
        return u!
      }
      const [buyer] = await tx.select({ phone: users.phoneE164 }).from(users).where(eq(users.id, o!.userId))
      await markPaid(tx, o!, emptied, { mismatch: !!res.payerMobile && res.payerMobile !== buyer!.phone, walletRisk: p.walletIrr > 0n && (await walletRisk(tx, o!.userId)) }, now)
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

