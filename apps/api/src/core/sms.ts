import type { DbLike } from '../db/client'
import { providerHealth, smsOutbox } from '../db/schema'

export interface SmsMessage {
  phoneE164: string
  template: string
  body: string
  /** Stable id of the outbox row: a live adapter must send it as the provider's idempotency/reference id (the job is at-least-once). */
  ref?: string
}

/** Provider abstraction (PRD: production SMS vendor undecided). Only the mock exists until a provider is approved. */
export interface SmsProvider {
  readonly name: string
  send(msg: SmsMessage): Promise<void>
  /** Writes this provider's row in provider_health. */
  reportHealth(): Promise<void>
}

/**
 * Deterministic mock: nothing leaves the machine. Messages land in sms_outbox, readable only through the
 * protected dev inbox (non-production + DEV_INBOX_ENABLED + MOCK_INBOX_PIN).
 */
export class MockSmsProvider implements SmsProvider {
  readonly name = 'mock-sms'
  constructor(private readonly db: DbLike) {}

  async send({ ref: _ref, ...msg }: SmsMessage): Promise<void> {
    await this.db.insert(smsOutbox).values({ ...msg, provider: this.name, status: 'mock_delivered' })
    await this.reportHealth()
  }

  async reportHealth(): Promise<void> {
    const row = { kind: 'sms', status: 'mock' as const, detail: 'Mock provider, no real SMS is sent', checkedAt: new Date() }
    await this.db
      .insert(providerHealth)
      .values({ provider: this.name, ...row })
      .onConflictDoUpdate({ target: providerHealth.provider, set: row })
  }
}
