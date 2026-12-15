// PaymentProvider abstraction (PRD §4.1). Only the deterministic mock works. ZarinPal and NextPay are candidates,
// not contracted: their adapters below are disabled contracts that refuse every call until a vendor accepts the
// business model and real credentials are approved (IMPLEMENTATION_DECISIONS.md, LIVE_PAYMENT_ENABLED=false).
import { createHmac, hkdfSync, randomUUID } from 'node:crypto'
import type { MockOutcome } from '@bixyshop/shared'
import type { Config } from '../../config'

export interface CreateInput {
  merchantRef: string
  amountIrr: bigint
  description: string
  expiresAt: Date
}
/** Server-to-server verification result. Only `paid` with matching amount, currency and merchant ref is proof. */
export interface VerifyResult {
  status: 'paid' | 'pending' | 'failed' | 'expired' | 'unknown'
  providerTxnId?: string
  amountIrr?: bigint
  currency?: string
  merchantRef?: string
  feeIrr?: bigint
  /** Mobile the payer's card is registered to, when the PSP reports it (payer-mismatch check). */
  payerMobile?: string
}

export interface PaymentProvider {
  readonly name: string
  /** Registers the payment at the PSP; the browser goes to redirectUrl. */
  create(input: CreateInput): Promise<{ authority: string; redirectUrl: string }>
  verify(input: { authority: string; amountIrr: bigint; merchantRef: string }): Promise<VerifyResult>
  /** Key of the signed callback (hex HMAC-SHA256 of `${timestamp}.${rawBody}`). */
  callbackKey(cfg: Config): Buffer
}

export const paymentCallbackSignature = (key: Buffer, timestamp: string, raw: string) => createHmac('sha256', key).update(`${timestamp}.${raw}`).digest('hex')

interface MockTxn {
  merchantRef: string
  amountIrr: bigint
  expiresAt: Date
  outcome: MockOutcome | null
  verifyCalls: number
  txnId: string
}

/**
 * Deterministic mock PSP (non-production only). The «bank» state lives in memory: `complete()` decides it, as the
 * customer would on the gateway page, and returns the signed callback the bank would send (or none: `unknown` is a
 * lost callback, found later by reconciliation). `pending` settles on the second verification.
 */
export class MockPaymentProvider implements PaymentProvider {
  readonly name = 'mock'
  private readonly txns = new Map<string, MockTxn>()
  /** Mobile used for `payer_mismatch` (someone else's card). */
  static readonly OTHER_PAYER = '+989350000000'

  async create(input: CreateInput) {
    const authority = `MOCK${randomUUID().replace(/-/g, '').slice(0, 24).toUpperCase()}`
    this.txns.set(authority, { merchantRef: input.merchantRef, amountIrr: input.amountIrr, expiresAt: input.expiresAt, outcome: null, verifyCalls: 0, txnId: `MT-${randomUUID().slice(0, 8)}` })
    return { authority, redirectUrl: `/payment/gateway?authority=${authority}` }
  }

  /** What the gateway page shows. */
  peek(authority: string) {
    const t = this.txns.get(authority)
    return t ? { amountIrr: t.amountIrr, merchantRef: t.merchantRef, expiresAt: t.expiresAt, done: t.outcome !== null } : null
  }

  /** The customer's choice on the mock gateway; returns the callback body to send, or null (no callback). */
  complete(authority: string, outcome: MockOutcome, now = new Date()) {
    const t = this.txns.get(authority)
    if (!t || t.outcome !== null) return { ok: false as const }
    if (t.expiresAt <= now) {
      t.outcome = 'failed'
      return { ok: false as const, expired: true }
    }
    t.outcome = outcome
    if (outcome === 'unknown') return { ok: true as const, callback: null }
    const ok = outcome !== 'failed' && outcome !== 'cancel'
    return { ok: true as const, callback: { eventId: `evt-${randomUUID()}`, authority, kind: 'payment' as const, status: ok ? ('OK' as const) : ('NOK' as const) } }
  }

  async verify(input: { authority: string; amountIrr: bigint; merchantRef: string }): Promise<VerifyResult> {
    const t = this.txns.get(input.authority)
    if (!t) return { status: 'unknown' }
    t.verifyCalls++
    if (t.outcome === null) return t.expiresAt <= new Date() ? { status: 'expired' } : { status: 'pending' }
    if (t.outcome === 'failed' || t.outcome === 'cancel') return { status: 'failed' }
    if (t.outcome === 'pending' && t.verifyCalls < 2) return { status: 'pending' }
    return {
      status: 'paid',
      providerTxnId: t.txnId,
      amountIrr: t.outcome === 'wrong_amount' ? t.amountIrr - 10n : t.amountIrr,
      currency: 'IRR',
      merchantRef: t.merchantRef,
      feeIrr: 0n,
      ...(t.outcome === 'payer_mismatch' ? { payerMobile: MockPaymentProvider.OTHER_PAYER } : {}),
    }
  }

  callbackKey(cfg: Config) {
    return Buffer.from(hkdfSync('sha256', Buffer.from(cfg.SESSION_SECRET), Buffer.alloc(0), 'bixyshop:payment-callback:mock:v1', 32))
  }
}

/** Disabled adapter contract for a candidate PSP: no call leaves the server until it is approved and configured. */
class DisabledProvider implements PaymentProvider {
  constructor(readonly name: string) {}
  async create(): Promise<never> {
    throw new Error(`${this.name}: payment provider not approved or configured`)
  }
  async verify(): Promise<VerifyResult> {
    return { status: 'unknown' }
  }
  callbackKey(): Buffer {
    throw new Error(`${this.name}: no callback key configured`)
  }
}
/** Candidate adapters (ZarinPal PaymentRequest/PaymentVerification, NextPay token/verify) map onto this contract. */
export const ZarinpalProvider = () => new DisabledProvider('zarinpal')
export const NextpayProvider = () => new DisabledProvider('nextpay')

/** Production has no approved PSP: payments are refused there (PAYMENT_UNAVAILABLE). */
export const defaultPaymentProvider = (cfg: Config): PaymentProvider => (cfg.NODE_ENV === 'production' ? new DisabledProvider('unconfigured') : new MockPaymentProvider())
