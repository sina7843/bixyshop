// V-05 (client voice): live chat is the main support channel. Every chat entry point calls openChat().
// The provider sits behind the SupportAdapter (IMPLEMENTATION_DECISIONS.md line 21). BIXY-06: the server says which
// provider is configured (GET /api/support/chat; Chatwoot self-hosted is the implementation path, its key lives in the
// server config). The widget script loads lazily on the first openChat(). With no provider, a failed load, or under
// ?fixture=design, no third-party script loads; outside the design fixture the customer is sent to the ticket form
// (members) or the contact form (guests): a chat outage never blocks tickets.
// Chatwoot sets its colour and file upload in the inbox settings (docs/RUNNING.md): brand colour from the --brand
// token, attachments off.
import { fixtureMode } from '@/fixtures'
import { api } from './api'
import { me } from './session'
import { notConnected, toast } from './toast'

/** A chat started from an order carries the order number and row. */
export interface ChatContext {
  order?: string
  row?: string
}

export interface ChatProvider {
  open(context?: ChatContext): void
}

interface WidgetConfig {
  provider: 'chatwoot'
  baseUrl: string
  websiteToken: string
  identity: { identifier: string; identifierHash: string; name: string | null; phone: string } | null
}

let provider: ChatProvider | null = null
let resolving: Promise<ChatProvider | null> | null = null

/** The design fixture keeps the reference screenshots free of a chat widget. */
export function setChatProvider(p: ChatProvider | null) {
  provider = fixtureMode === 'design' ? null : p
}

type ChatwootWindow = Window & {
  chatwootSettings?: Record<string, unknown>
  chatwootSDK?: { run(o: { websiteToken: string; baseUrl: string }): void }
  $chatwoot?: { toggle(state?: 'open' | 'close'): void; setUser(id: string, u: Record<string, unknown>): void; setCustomAttributes(a: Record<string, string>): void; setLocale(l: string): void }
}

/** Chatwoot website widget (RTL, Persian, own launcher hidden: our entry points open it). */
function chatwoot(cfg: WidgetConfig): Promise<ChatProvider> {
  const w = window as ChatwootWindow
  return new Promise((resolve, reject) => {
    w.chatwootSettings = { position: 'right', locale: 'fa', type: 'standard', hideMessageBubble: true, launcherTitle: 'گفت‌وگو با پشتیبانی' }
    window.addEventListener(
      'chatwoot:ready',
      () => {
        if (cfg.identity) w.$chatwoot!.setUser(cfg.identity.identifier, { identifier_hash: cfg.identity.identifierHash, name: cfg.identity.name ?? undefined, phone_number: cfg.identity.phone })
        resolve({
          open(context) {
            if (context?.order) w.$chatwoot!.setCustomAttributes({ order: context.order, ...(context.row ? { row: context.row } : {}) })
            w.$chatwoot!.toggle('open')
          },
        })
      },
      { once: true },
    )
    const s = document.createElement('script')
    s.src = `${cfg.baseUrl}/packs/js/sdk.js`
    s.async = true
    s.onload = () => w.chatwootSDK?.run({ websiteToken: cfg.websiteToken, baseUrl: cfg.baseUrl })
    s.onerror = () => reject(new Error('chat widget unavailable'))
    document.head.append(s)
    setTimeout(() => reject(new Error('chat widget timeout')), 10_000)
  })
}

async function resolveProvider(): Promise<ChatProvider | null> {
  try {
    const { chat } = await api<{ chat: WidgetConfig | null }>('/api/support/chat')
    return chat?.provider === 'chatwoot' ? await chatwoot(chat) : null
  } catch {
    resolving = null // try again on the next click
    return null
  }
}

/** No live chat right now: the durable ticket path (offline form) instead. */
async function fallback(context?: ChatContext) {
  toast('گفت‌وگوی آنلاین الان در دسترس نیست. پیامتان را بفرستید تا پاسخش را در تیکت بگیرید.', 'info')
  const { router } = await import('@/router')
  if (me.value) await router.push({ name: 'account-support-new', query: context?.order ? { order: context.order, ...(context.row ? { row: context.row } : {}) } : {} })
  else await router.push({ path: '/contact', hash: '#contact-form-title' })
}

export async function openChat(context?: ChatContext) {
  if (provider) return provider.open(context)
  if (fixtureMode === 'design') return notConnected('chat:open')
  resolving ??= resolveProvider()
  const p = await resolving
  if (p) {
    provider = p
    p.open(context)
  } else await fallback(context)
}
