// BIXY-06 client: support tickets, the contact form, the chat widget config, staff tickets and canned replies.
// The server decides every state and who may see what; the browser maps them to the design chips.
import { ATTACHMENTS_PER_TICKET, type TicketStatus as ServerStatus } from '@bixyshop/shared'
import type { ChatSender } from '@/ds/ChatBubble.vue'
import type { Tone } from '@/ds/StatusChip.vue'
import type { TicketStatus as Chip } from '@/ds/TicketItem.vue'
import { api, ApiError, getCsrfToken } from './api'

export interface TicketSummary {
  id: string
  number: number
  subject: string
  category: string
  categoryFa: string
  status: ServerStatus
  statusFa: string
  channel: string
  orderRef: string | null
  rowRef: string | null
  createdAt: string
  updatedAt: string
}
export interface TicketMessage {
  id: string
  author: 'customer' | 'staff' | 'system'
  name: string | null
  internal?: boolean
  body: string
  attachment: { id: string; fileName: string; scanStatus: string } | null
  createdAt: string
}
export interface CustomerTicket extends TicketSummary {
  expectedReplyBy: string | null
  canReply: boolean
  messages: TicketMessage[]
}
export interface OrderSummary {
  id: string
  number: number
  status: string
  lines: { lineNo: number; label: string; gameName: string; status: import('@bixyshop/shared').LineStatus; statusFa: string; assignee: string | null }[]
  events: { titleFa: string; at: string }[]
}

// ---- customer ------------------------------------------------------------------------------------------------
export const supportInfo = () => api<{ faq: { q: string; a: string }[]; hours: { start: number; end: number; note: string; open: boolean }; categories: { value: string; label: string }[] }>('/api/support/info')
export const myTickets = (state: 'open' | 'closed') => api<{ tickets: (TicketSummary & { unread: boolean })[]; counts: { open: number; closed: number } }>(`/api/support/tickets?state=${state}`)
export const myTicket = (id: string) => api<{ ticket: CustomerTicket; order: OrderSummary | null }>(`/api/support/tickets/${encodeURIComponent(id)}`)
export const ticketCreate = (b: { category: string; orderId?: string | null; row?: number | null; message: string }) => api<{ ticket: CustomerTicket }>('/api/support/tickets', { method: 'POST', body: b })
export const ticketReply = (id: string, body: string) => api<{ ticket: CustomerTicket }>(`/api/support/tickets/${id}/messages`, { method: 'POST', body: { body } })
export const contactSend = (b: { name?: string; contact: string; subject?: string; message: string }) => api<{ ticket: { number: number; expectedReplyBy: string | null; hoursNote: string } }>('/api/support/contact', { method: 'POST', body: b })

// QA-20: the server's reason in words the customer can act on.
const ATTACH_FA: Record<string, string> = {
  ATTACHMENT_TYPE: 'این فایل پذیرفته نمی‌شود. تصویر PNG، JPG یا WebP بفرستید.',
  ATTACHMENT_LIMIT: `برای هر تیکت تا ${ATTACHMENTS_PER_TICKET.toLocaleString('fa-IR')} تصویر می‌توانید بفرستید.`,
  ATTACHMENT_INFECTED: 'این تصویر در بررسی امنیتی مشکل داشت و فرستاده نشد. تصویر دیگری بفرستید.',
  TICKET_CLOSED: 'این تیکت بسته شده است. برای ادامه، تیکت تازه بزنید.',
}
/** Screenshot upload: raw image body (the server sniffs the type, scans it and limits size and count). */
export async function ticketAttach(id: string, file: File): Promise<{ ticket: CustomerTicket }> {
  const csrf = getCsrfToken()
  const res = await fetch(`/api/support/tickets/${id}/attachments`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'content-type': file.type || 'application/octet-stream', 'x-file-name': encodeURIComponent(file.name.slice(0, 80)), accept: 'application/json', ...(csrf ? { 'x-csrf-token': csrf } : {}) },
    body: file,
  }).catch(() => null)
  const data = res ? await res.json().catch(() => null) : null
  if (res?.ok) return data
  throw new ApiError(res?.status ?? 0, data?.errorCode ?? 'NETWORK', res?.status === 413 ? 'تصویر بزرگ‌تر از ۱ مگابایت است.' : (ATTACH_FA[data?.details?.reason] ?? data?.messageFa ?? 'تصویر فرستاده نشد.'))
}

// ---- staff ---------------------------------------------------------------------------------------------------
export interface AdminTicketRow extends TicketSummary {
  priority: string
  phone: string | null
  assignee: { id: string; name: string; me: boolean } | null
  firstResponseDueAt: string | null
  overdue: boolean
  unread: boolean
}
export interface AdminTicketDetail {
  ticket: AdminTicketRow & { messages: TicketMessage[]; resolutionDueAt: string | null; firstRespondedAt: string | null; incident: boolean }
  customer: { id: string | null; name: string | null; phone: string | null; level: number | null; tickets: number }
  order: OrderSummary | null
}
export type AdminTab = 'unanswered' | 'mine' | 'waiting' | 'closed'
export const adminTickets = (tab: AdminTab, customer = '') =>
  api<{ tickets: AdminTicketRow[]; counts: Record<AdminTab, number>; total: number }>(`/api/admin/tickets?tab=${tab}${customer ? `&customer=${encodeURIComponent(customer)}` : ''}`)
export const adminTicket = (id: string) => api<AdminTicketDetail>(`/api/admin/tickets/${id}`)
/** Acknowledges the ticket's open staff alerts (an explicit POST; viewing alone changes nothing). */
export const adminAck = (id: string) => api<{ acknowledged: number }>(`/api/admin/tickets/${id}/ack`, { method: 'POST' })
/** `notified: 'none'` = a guest without a mobile (email): nobody is told automatically. */
export const adminReply = (id: string, body: string, internal: boolean) =>
  api<{ notified: 'account' | 'sms' | 'none' }>(`/api/admin/tickets/${id}/messages`, { method: 'POST', body: { body, internal } })
export const adminPatch = (id: string, b: { status?: ServerStatus; priority?: string }) => api<unknown>(`/api/admin/tickets/${id}`, { method: 'PATCH', body: b })
export const adminAssign = (id: string, staffId: string | null) => api<unknown>(`/api/admin/tickets/${id}/assign`, { method: 'POST', body: { staffId } })
export const supportStaff = () => api<{ staff: { id: string; name: string }[] }>('/api/admin/support/staff')
export const cannedFor = (id: string) => api<{ texts: { id: string; title: string; text: string }[] }>(`/api/admin/tickets/${id}/canned`)
export const cannedCreate = (title: string, body: string) => api<unknown>('/api/admin/canned-texts', { method: 'POST', body: { title, body } })

// ---- design-chip mapping -------------------------------------------------------------------------------------
/** Customer list chip: «پاسخ داده شد» when it is the customer's turn. */
export const customerChip = (s: ServerStatus): Chip => (s === 'RESOLVED' || s === 'CLOSED' ? 'closed' : s === 'WAITING_FOR_CUSTOMER' ? 'answered' : s === 'OPEN' ? 'open' : 'waiting')
/** Staff list chip: «باز» when it is the staff's turn. */
export const staffChip = (s: ServerStatus): Chip => (s === 'RESOLVED' || s === 'CLOSED' ? 'closed' : s === 'WAITING_FOR_CUSTOMER' ? 'waiting' : 'open')
export const statusTone = (s: ServerStatus): Tone => (s === 'WAITING_FOR_CUSTOMER' ? 'ok' : s === 'ESCALATED' ? 'err' : s === 'RESOLVED' || s === 'CLOSED' ? 'neutral' : 'info')

/** Tehran clock time in Persian digits («۱۹:۰۲»). */
export const faTime = (iso: string) => new Date(iso).toLocaleTimeString('fa-IR', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Tehran', hour12: false })

/** Messages → ChatBubble props. `staffView`: the colleague is «me», the customer is the other side. */
export function bubbles(msgs: TicketMessage[], staffView = false): { sender: ChatSender; name?: string; time?: string; text: string; note?: boolean; attachment?: TicketMessage['attachment'] }[] {
  return msgs.map((m) => {
    if (m.author === 'system') return { sender: 'system', text: m.body, note: !!m.internal }
    const mine = staffView ? m.author === 'staff' : m.author === 'customer'
    const name = m.author === 'staff' ? (m.name ?? 'پشتیبانی') : staffView ? 'مشتری' : undefined
    return { sender: mine ? 'me' : 'agent', name: mine && !staffView ? undefined : name, time: faTime(m.createdAt), text: m.body, note: !!m.internal, attachment: m.attachment }
  })
}
