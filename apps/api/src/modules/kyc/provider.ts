// VerificationProvider (PRD §5.4): the only way a provider result enters the system, besides the signed callback.
// Zohal (client choice), Finnotech and api.ir are candidates only; no adapter exists until a contract and the
// legal review are approved (IMPLEMENTATION_DECISIONS.md line 20). Mock by default; nothing leaves the process.
import { hkdfSync, randomUUID } from 'node:crypto'
import type { Config } from '../../config'
import type { ProviderResult } from '@bixyshop/shared'

export interface MatchInput {
  requestId: string
  nationalCode: string
  mobileE164: string
}
/** `pending`: the result arrives later through POST /api/kyc/provider-callback. */
export interface ProviderOutcome {
  result: Exclude<ProviderResult, 'timeout'>
  providerRef: string | null
}

export interface VerificationProvider {
  readonly name: string
  /** Shahkar-style mobile ↔ national code ownership check. */
  matchMobile(input: MatchInput, signal: AbortSignal): Promise<ProviderOutcome>
  /** HMAC key of this provider's callbacks. */
  callbackKey(cfg: Config): Buffer
}

/**
 * Deterministic mock. Only test codes that start with seven zeros have a scripted result, chosen by their 8th
 * digit: 1 match, 2 mismatch, 3 unavailable, 4 manual review, 5 timeout (never answers), 6 pending (callback
 * later). Every other (real-looking) code goes to manual review: the mock never approves a real identity.
 */
export class MockVerificationProvider implements VerificationProvider {
  readonly name = 'mock'
  async matchMobile(input: MatchInput, signal: AbortSignal): Promise<ProviderOutcome> {
    const ref = `mock-${randomUUID()}`
    if (!input.nationalCode.startsWith('0000000')) return { result: 'manual_review', providerRef: ref }
    switch (input.nationalCode[7]) {
      case '1':
        return { result: 'match', providerRef: ref }
      case '2':
        return { result: 'mismatch', providerRef: ref }
      case '3':
        return { result: 'unavailable', providerRef: null }
      case '5':
        return new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason), { once: true }))
      case '6':
        return { result: 'pending', providerRef: ref }
      default:
        return { result: 'manual_review', providerRef: ref }
    }
  }
  callbackKey(cfg: Config) {
    return Buffer.from(hkdfSync('sha256', Buffer.from(cfg.SESSION_SECRET), Buffer.alloc(0), 'bixyshop:kyc-callback:mock:v1', 32))
  }
}

/** No approved provider: every automatic check is "unavailable", so the outage rule (manual queue) applies. */
export class UnconfiguredProvider implements VerificationProvider {
  readonly name = 'none'
  async matchMobile(): Promise<ProviderOutcome> {
    return { result: 'unavailable', providerRef: null }
  }
  callbackKey(cfg: Config) {
    return Buffer.from(hkdfSync('sha256', Buffer.from(cfg.SESSION_SECRET), Buffer.alloc(0), 'bixyshop:kyc-callback:none:v1', 32))
  }
}

/** Production never runs the mock: a mock "match" on real data would grant a level nobody checked. */
export const defaultProvider = (cfg: Config): VerificationProvider =>
  cfg.NODE_ENV === 'production' ? new UnconfiguredProvider() : new MockVerificationProvider()

/** Calls the provider with a deadline; a timeout or a thrown error is reported as such, never as a result. */
export async function callProvider(p: VerificationProvider, input: MatchInput, timeoutMs: number): Promise<{ result: ProviderResult; providerRef: string | null }> {
  const ctl = new AbortController()
  const timer = setTimeout(() => ctl.abort(new Error('timeout')), timeoutMs)
  try {
    return await p.matchMobile(input, ctl.signal)
  } catch {
    return { result: ctl.signal.aborted ? 'timeout' : 'unavailable', providerRef: null }
  } finally {
    clearTimeout(timer)
  }
}
