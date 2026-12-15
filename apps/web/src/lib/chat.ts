// V-05 (client voice): live chat is the main support channel. Every chat entry point calls openChat().
// The provider sits behind the SupportAdapter (IMPLEMENTATION_DECISIONS.md line 21); BIXY-06 picks it (Chatwoot first)
// and registers it with setChatProvider(). Until then, and always under ?fixture=design, no third-party script loads.
// Provider rules (BIXY-06, docs/stage-notes/BIXY-06.md): key in config, not in code; load lazily (first interaction or
// idle); launcher at the bottom start above the mobile tab bar and the BuyBar; RTL; brand colour read from the CSS token
// at runtime; file upload off. A chat outage never blocks tickets.
import { fixtureMode } from '@/fixtures'
import { notConnected } from './toast'

/** A chat started from an order carries the order number and row. */
export interface ChatContext {
  order?: string
  row?: string
}

export interface ChatProvider {
  open(context?: ChatContext): void
}

let provider: ChatProvider | null = null

/** The design fixture keeps the reference screenshots free of a chat widget. */
export function setChatProvider(p: ChatProvider | null) {
  provider = fixtureMode === 'design' ? null : p
}

export function openChat(context?: ChatContext) {
  if (provider) provider.open(context)
  else notConnected('chat:open')
}
