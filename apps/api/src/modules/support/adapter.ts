// SupportAdapter (IMPLEMENTATION_DECISIONS.md line 21, PRD §8.3, §18.2): the replaceable live-chat provider. Tickets
// never depend on it: a chat conversation is mirrored into a native ticket, and with no provider the customer uses
// the ticket form. Chatwoot (self-hosted) is the implementation path; nothing here is an approved vendor contract.
//
// Chatwoot facts used (verify against the pilot instance's version before going live):
// - website widget: `${base}/packs/js/sdk.js`, `window.chatwootSDK.run({ websiteToken, baseUrl })`;
// - identity validation: `identifier_hash` = hex HMAC-SHA256(inbox HMAC token, identifier), sent with `setUser`;
// - webhook events `conversation_created`, `conversation_status_changed`, `message_created` (JSON body with `event`).
// Webhook authenticity: `x-chatwoot-timestamp` + `x-chatwoot-signature` = `sha256=` hex HMAC-SHA256(secret,
// `${timestamp}.${rawBody}`). If the pilot's Chatwoot version does not sign webhooks, a verifying reverse proxy
// must add this signature (docs/RUNNING.md); unsigned webhooks are always refused.
import { createHmac, hkdfSync, timingSafeEqual } from 'node:crypto'
import type { Config } from '../../config'

/** Normalised chat event (idempotent by its keys). */
export type ChatEvent =
  | { kind: 'conversation'; conversationId: string; status: 'open' | 'pending' | 'resolved' | 'snoozed'; contact: ChatContact; context: { order?: string; row?: string } }
  | { kind: 'message'; conversationId: string; messageId: string; from: 'customer' | 'agent'; private: boolean; body: string; agentName: string | null; contact: ChatContact; context: { order?: string; row?: string } }

/** `identifier` is trusted only because the inbox enforces identity validation (signed setUser). */
export interface ChatContact {
  identifier: string | null
  name: string | null
  phone: string | null
}

export interface WidgetConfig {
  provider: 'chatwoot'
  baseUrl: string
  websiteToken: string
  identity: { identifier: string; identifierHash: string; name: string | null; phone: string } | null
}

export interface SupportAdapter {
  readonly name: string
  /** Browser config for the widget, or null (no live chat: the web falls back to the ticket form). */
  widget(user: { id: string; phoneE164: string; displayName: string | null } | null): WidgetConfig | null
  verify(headers: Record<string, unknown>, raw: string, now?: Date): boolean
  map(body: unknown): ChatEvent[]
}

export const WEBHOOK_SKEW_SECONDS = 300

export const supportWebhookSignature = (key: Buffer | string, timestamp: string, raw: string) => `sha256=${createHmac('sha256', key).update(`${timestamp}.${raw}`).digest('hex')}`

const safeEqual = (a: string, b: string) => {
  const x = Buffer.from(a)
  const y = Buffer.from(b)
  return x.length === y.length && timingSafeEqual(x, y)
}

const str = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : null)
const idStr = (v: unknown) => (typeof v === 'number' || (typeof v === 'string' && /^[\w-]{1,64}$/.test(v)) ? String(v) : null)
const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {})

function contactOf(conv: Record<string, unknown>, sender?: Record<string, unknown>): ChatContact {
  const s = sender && sender.type === 'contact' ? sender : obj(obj(conv.meta).sender)
  return { identifier: str(s.identifier), name: str(s.name), phone: str(s.phone_number) }
}
function contextOf(conv: Record<string, unknown>) {
  const a = obj(conv.custom_attributes)
  const order = typeof a.order === 'string' || typeof a.order === 'number' ? String(a.order) : undefined
  const row = typeof a.row === 'string' || typeof a.row === 'number' ? String(a.row) : undefined
  return { ...(order ? { order } : {}), ...(row ? { row } : {}) }
}

/** Maps Chatwoot webhook bodies; unknown events and activity/template messages map to nothing. */
export function mapChatwoot(body: unknown): ChatEvent[] {
  const b = obj(body)
  const event = b.event
  if (event === 'conversation_created' || event === 'conversation_status_changed') {
    const id = idStr(b.id)
    const status = b.status
    if (!id || (status !== 'open' && status !== 'pending' && status !== 'resolved' && status !== 'snoozed')) return []
    return [{ kind: 'conversation', conversationId: id, status, contact: contactOf(b), context: contextOf(b) }]
  }
  if (event === 'message_created') {
    const conv = obj(b.conversation)
    const conversationId = idStr(conv.id)
    const messageId = idStr(b.id)
    const content = str(b.content)
    const type = b.message_type
    if (!conversationId || !messageId || !content || (type !== 'incoming' && type !== 'outgoing')) return []
    const sender = obj(b.sender)
    return [
      {
        kind: 'message',
        conversationId,
        messageId,
        from: type === 'incoming' ? 'customer' : 'agent',
        private: b.private === true,
        body: content.slice(0, 4000),
        agentName: type === 'outgoing' ? str(sender.name) : null,
        contact: contactOf(conv, sender),
        context: contextOf(conv),
      },
    ]
  }
  return []
}

function verifySigned(key: Buffer | string, headers: Record<string, unknown>, raw: string, now: Date) {
  const ts = String(headers['x-chatwoot-timestamp'] ?? '')
  const sig = String(headers['x-chatwoot-signature'] ?? '')
  if (!/^\d{10}$/.test(ts) || !(Math.abs(now.getTime() / 1000 - Number(ts)) <= WEBHOOK_SKEW_SECONDS)) return false
  return safeEqual(sig.startsWith('sha256=') ? sig : `sha256=${sig}`, supportWebhookSignature(key, ts, raw))
}

/** Self-hosted Chatwoot (needs SUPPORT_PROVIDER=chatwoot, LIVE_SUPPORT_ENABLED and the CHATWOOT_* values). */
export class ChatwootAdapter implements SupportAdapter {
  readonly name = 'chatwoot'
  constructor(private readonly cfg: Pick<Config, 'CHATWOOT_BASE_URL' | 'CHATWOOT_WEBSITE_TOKEN' | 'CHATWOOT_HMAC_TOKEN' | 'CHATWOOT_WEBHOOK_SECRET'>) {}

  widget(user: { id: string; phoneE164: string; displayName: string | null } | null): WidgetConfig {
    return {
      provider: 'chatwoot',
      baseUrl: this.cfg.CHATWOOT_BASE_URL!.replace(/\/$/, ''),
      websiteToken: this.cfg.CHATWOOT_WEBSITE_TOKEN!,
      // Members are identified by their account (and phone); the hash stops anyone from posing as them.
      identity: user ? { identifier: user.id, identifierHash: createHmac('sha256', this.cfg.CHATWOOT_HMAC_TOKEN!).update(user.id).digest('hex'), name: user.displayName, phone: user.phoneE164 } : null,
    }
  }
  verify(headers: Record<string, unknown>, raw: string, now = new Date()) {
    return verifySigned(this.cfg.CHATWOOT_WEBHOOK_SECRET!, headers, raw, now)
  }
  map = mapChatwoot
}

/**
 * Isolated mock (default, non-production webhooks only): the same Chatwoot event mapping, a key derived from
 * SESSION_SECRET, and no widget, so the web shows the ticket form as the chat fallback.
 */
export class MockSupportAdapter implements SupportAdapter {
  readonly name = 'mock'
  constructor(private readonly cfg: Pick<Config, 'SESSION_SECRET' | 'NODE_ENV'>) {}
  key() {
    return Buffer.from(hkdfSync('sha256', Buffer.from(this.cfg.SESSION_SECRET), Buffer.alloc(0), 'bixyshop:support-webhook:mock:v1', 32))
  }
  widget() {
    return null
  }
  verify(headers: Record<string, unknown>, raw: string, now = new Date()) {
    return this.cfg.NODE_ENV !== 'production' && verifySigned(this.key(), headers, raw, now)
  }
  map = mapChatwoot
}

export const supportAdapterFor = (cfg: Config): SupportAdapter => (cfg.SUPPORT_PROVIDER === 'chatwoot' ? new ChatwootAdapter(cfg) : new MockSupportAdapter(cfg))
