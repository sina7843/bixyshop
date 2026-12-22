// BIXY-05 payment API (PRD §4.1, §11): start, status/recheck (the result page polls), the signed provider callback
// (unique event ids, replay window), the mock gateway (non-production only) and finance reconciliation/disputes.
import type { FastifyInstance } from 'fastify'
import { eq } from 'drizzle-orm'
import { mockCompleteBody, paymentCallbackBody, paymentStartBody, reasonBody, walletTopupBody } from '@bixyshop/shared'
import { orders, paymentEvents, payments } from '../../db/schema'
import { AppError } from '../../core/errors'
import { safeEqual } from '../../core/crypto'
import { enforceRateLimit } from '../../core/rate-limit'
import { requireAuth, requirePermission } from '../../core/auth-hooks'
import { findOrder, walletBalance } from '../fulfillment/service'
import { MockPaymentProvider, paymentCallbackSignature } from './provider'
import { applyVerification, openDispute, startPayment, startTopup, topupChargeback } from './service'
import { assertCheckoutOpen } from '../ops/service'

const CALLBACK_SKEW_SECONDS = 300

const uuidParam = (v: unknown) => {
  const s = String(v ?? '')
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s)) throw new AppError('NOT_FOUND')
  return s
}

export async function paymentRoutes(app: FastifyInstance): Promise<void> {
  const provider = app.payments
  const auth = { preHandler: requireAuth }

  const ownPayment = async (id: string, userId: string) => {
    const [r] = await app.db.select({ p: payments, userId: orders.userId, number: orders.number, orderStatus: orders.status }).from(payments).innerJoin(orders, eq(orders.id, payments.orderId)).where(eq(payments.id, uuidParam(id)))
    if (!r || r.userId !== userId) throw new AppError('NOT_FOUND')
    return r
  }
  const paymentOut = (p: typeof payments.$inferSelect) => ({ id: p.id, status: p.status, amountIrr: p.amountIrr.toString(), walletIrr: p.walletIrr.toString(), refId: p.providerTxnId, verifiedAt: p.verifiedAt?.toISOString() ?? null, createdAt: p.createdAt.toISOString() })
  const statusDto = (r: Awaited<ReturnType<typeof ownPayment>>) => ({
    payment: paymentOut(r.p),
    order: { id: r.p.orderId!, number: r.number, status: r.orderStatus },
  })

  app.post('/api/payments/start', auth, async (req, reply) => {
    const me = req.session!.user.id
    await enforceRateLimit(app.db, `pay:user:${me}`, { limit: 20, windowSeconds: 600 })
    const { orderId, method } = paymentStartBody.parse(req.body)
    await assertCheckoutOpen(app.db) // BIXY-07 emergency pause (callbacks and verification keep running)
    const r = await startPayment(app.db, app.config, provider, orderId, me, method)
    return reply.status(201).send({ paymentId: r.payment.id, redirectUrl: r.redirectUrl })
  })

  /** Polled by the result page; never trusts the redirect, only the stored (verified) state. */
  app.get<{ Params: { id: string } }>('/api/payments/:id', auth, async (req) => statusDto(await ownPayment(req.params.id, req.session!.user.id)))

  /** «بررسی دوباره»: asks the provider again (server to server). */
  app.post<{ Params: { id: string } }>('/api/payments/:id/recheck', auth, async (req) => {
    const me = req.session!.user.id
    await enforceRateLimit(app.db, `pay:recheck:${me}`, { limit: 20, windowSeconds: 60 })
    const r = await ownPayment(req.params.id, me)
    await applyVerification(app.db, provider, r.p.id, 'recheck', me)
    return statusDto(await ownPayment(req.params.id, me))
  })

  // ---- wallet top-up: the same attempt, callback and reconciliation, without an order ---------------------------

  const ownTopup = async (id: string, userId: string) => {
    const [p] = await app.db.select().from(payments).where(eq(payments.id, uuidParam(id)))
    if (!p || p.topupUserId !== userId) throw new AppError('NOT_FOUND')
    return p
  }
  const topupDto = async (p: typeof payments.$inferSelect) => ({ payment: { ...paymentOut(p), merchantRef: p.merchantRef }, balanceIrr: (await walletBalance(app.db, p.topupUserId!)).toString() })

  app.post('/api/account/wallet/topups', auth, async (req, reply) => {
    const me = req.session!.user.id
    await enforceRateLimit(app.db, `topup:user:${me}`, { limit: 10, windowSeconds: 600 })
    const { amountIrr } = walletTopupBody.parse(req.body)
    await assertCheckoutOpen(app.db)
    const r = await startTopup(app.db, app.config, provider, me, BigInt(amountIrr))
    return reply.status(201).send({ paymentId: r.payment.id, redirectUrl: r.redirectUrl })
  })
  app.get<{ Params: { id: string } }>('/api/account/wallet/topups/:id', auth, async (req) => topupDto(await ownTopup(req.params.id, req.session!.user.id)))
  app.post<{ Params: { id: string } }>('/api/account/wallet/topups/:id/recheck', auth, async (req) => {
    const me = req.session!.user.id
    await enforceRateLimit(app.db, `pay:recheck:${me}`, { limit: 20, windowSeconds: 60 })
    const p = await ownTopup(req.params.id, me)
    await applyVerification(app.db, provider, p.id, 'recheck', me)
    return topupDto(await ownTopup(p.id, me))
  })

  // ---- provider callback: no session; authenticity by signature, replay by event id + timestamp ----------------

  await app.register(async (cb) => {
    cb.addContentTypeParser('application/json', { parseAs: 'string' }, (_req, body, done) => done(null, body))
    cb.post('/api/webhooks/payment-provider', async (req) => {
      const raw = typeof req.body === 'string' ? req.body : ''
      const ts = String(req.headers['x-payment-timestamp'] ?? '')
      const sig = String(req.headers['x-payment-signature'] ?? '')
      const skew = Math.abs(Date.now() / 1000 - Number(ts))
      let key: Buffer
      try {
        key = provider.callbackKey(app.config)
      } catch {
        throw new AppError('CALLBACK_INVALID')
      }
      if (!/^\d{10}$/.test(ts) || !(skew <= CALLBACK_SKEW_SECONDS) || !safeEqual(sig, paymentCallbackSignature(key, ts, raw))) {
        req.log.warn({ provider: provider.name }, 'payment callback refused: bad signature or timestamp')
        throw new AppError('CALLBACK_INVALID')
      }
      let parsed: unknown
      try {
        parsed = JSON.parse(raw)
      } catch {
        throw new AppError('VALIDATION_FAILED')
      }
      const b = paymentCallbackBody.parse(parsed)
      const [p] = await app.db.select().from(payments).where(eq(payments.authority, b.authority))
      const fresh = await app.db.insert(paymentEvents).values({ paymentId: p?.id ?? null, provider: provider.name, eventId: b.eventId, kind: b.kind === 'chargeback' ? 'chargeback' : 'callback', result: b.status ?? null }).onConflictDoNothing().returning()
      if (!fresh.length) return { ok: true, duplicate: true }
      if (!p) return { ok: true, ignored: true }
      if (b.kind === 'chargeback') {
        await app.db.transaction(async (tx) => {
          if (p.orderId) await openDispute(tx, p.orderId, null, 'chargeback reported by the provider')
          else await topupChargeback(tx, p)
        })
        return { ok: true, disputed: true }
      }
      // The callback is only a hint: the server verifies with the provider before anything moves.
      const after = await applyVerification(app.db, provider, p.id, 'callback')
      return { ok: true, status: after?.status ?? null }
    })
  })

  // ---- mock gateway (deterministic; never in production) ------------------------------------------------------

  if (provider instanceof MockPaymentProvider && app.config.NODE_ENV !== 'production') {
    /** The buyer's own attempt only (the mock bank page is not a way to pay someone else's order). */
    const ownAttempt = async (authority: string, userId: string) => {
      const [r] = await app.db.select({ id: payments.id, topupUserId: payments.topupUserId, buyerId: orders.userId }).from(payments).leftJoin(orders, eq(orders.id, payments.orderId)).where(eq(payments.authority, authority))
      if (!r || (r.topupUserId ?? r.buyerId) !== userId) throw new AppError('NOT_FOUND')
      return r
    }
    app.get<{ Params: { authority: string } }>('/api/payments/mock/:authority', auth, async (req) => {
      const t = provider.peek(req.params.authority)
      if (!t) throw new AppError('NOT_FOUND')
      const p = await ownAttempt(req.params.authority, req.session!.user.id)
      return { mock: true, paymentId: p.id, amountIrr: t.amountIrr.toString(), merchantRef: t.merchantRef, expiresAt: t.expiresAt.toISOString(), done: t.done }
    })
    /** The customer's choice on the mock gateway; the mock bank then sends its signed callback to our webhook. */
    app.post<{ Params: { authority: string } }>('/api/payments/mock/:authority/complete', auth, async (req) => {
      const { outcome } = mockCompleteBody.parse(req.body)
      const p = await ownAttempt(req.params.authority, req.session!.user.id)
      const r = provider.complete(req.params.authority, outcome)
      if (!r.ok) throw new AppError('CONFLICT', { details: { reason: 'expired' in r ? 'GATEWAY_EXPIRED' : 'GATEWAY_DONE' } })
      if (r.callback) {
        const body = JSON.stringify(r.callback)
        const ts = String(Math.floor(Date.now() / 1000))
        await app.inject({
          method: 'POST',
          url: '/api/webhooks/payment-provider',
          headers: { 'content-type': 'application/json', 'x-payment-timestamp': ts, 'x-payment-signature': paymentCallbackSignature(provider.callbackKey(app.config), ts, body) },
          payload: body,
        })
      }
      return { redirect: `${p.topupUserId ? '/account/wallet/result' : '/payment/result'}?payment=${p.id}` }
    })
  }

  // ---- finance -----------------------------------------------------------------------------------------------

  app.post<{ Params: { id: string } }>('/api/admin/payments/:id/reconcile', { preHandler: requirePermission('finance') }, async (req) => {
    const p = await applyVerification(app.db, provider, uuidParam(req.params.id), 'reconcile', req.session!.user.id)
    if (!p) throw new AppError('NOT_FOUND')
    return { payment: { id: p.id, status: p.status } }
  })

  app.post<{ Params: { ref: string } }>('/api/admin/orders/:ref/dispute', { preHandler: requirePermission('finance') }, async (req) => {
    const { reason } = reasonBody.parse(req.body)
    const o = await findOrder(app.db, req.params.ref)
    const u = await app.db.transaction((tx) => openDispute(tx, o.id, req.session!.user.id, reason))
    return { order: { id: u.id, status: u.status } }
  })
}
