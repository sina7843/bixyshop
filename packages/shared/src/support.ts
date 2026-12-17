// BIXY-06 support tickets (PRD §8, §18.5): states, categories, priorities, SLA policy, curated FAQ and canned-text
// variables. Plain module (no zod) so the web can import it.

export const TICKET_STATUSES = ['OPEN', 'WAITING_FOR_CUSTOMER', 'WAITING_FOR_STAFF', 'ESCALATED', 'RESOLVED', 'CLOSED'] as const
export type TicketStatus = (typeof TICKET_STATUSES)[number]
/** Not finished: the SLA clocks run and staff see it in the open queues. */
export const TICKET_ACTIVE: readonly TicketStatus[] = ['OPEN', 'WAITING_FOR_CUSTOMER', 'WAITING_FOR_STAFF', 'ESCALATED']
/** Waiting on staff (unanswered queue). */
export const TICKET_STAFF_TURN: readonly TicketStatus[] = ['OPEN', 'WAITING_FOR_STAFF', 'ESCALATED']

/** Staff moves (customer messages move the ticket to WAITING_FOR_STAFF, staff replies to WAITING_FOR_CUSTOMER). */
export const TICKET_TRANSITIONS: Record<TicketStatus, readonly TicketStatus[]> = {
  OPEN: ['WAITING_FOR_CUSTOMER', 'WAITING_FOR_STAFF', 'ESCALATED', 'RESOLVED', 'CLOSED'],
  WAITING_FOR_CUSTOMER: ['WAITING_FOR_STAFF', 'ESCALATED', 'RESOLVED', 'CLOSED'],
  WAITING_FOR_STAFF: ['WAITING_FOR_CUSTOMER', 'ESCALATED', 'RESOLVED', 'CLOSED'],
  ESCALATED: ['WAITING_FOR_CUSTOMER', 'WAITING_FOR_STAFF', 'RESOLVED', 'CLOSED'],
  // Reopen: the customer writes again within REOPEN_DAYS, or staff reopen it.
  RESOLVED: ['WAITING_FOR_STAFF', 'CLOSED'],
  CLOSED: [],
}
export const canMoveTicket = (from: TicketStatus, to: TicketStatus) => TICKET_TRANSITIONS[from].includes(to)

/** A resolved ticket can be reopened by the customer for this long; after that it closes and a new ticket is needed. */
export const REOPEN_DAYS = 7

export const TICKET_STATUS_FA: Record<TicketStatus, string> = {
  OPEN: 'باز',
  WAITING_FOR_CUSTOMER: 'منتظر پاسخ شما',
  WAITING_FOR_STAFF: 'در انتظار پاسخ پشتیبانی',
  ESCALATED: 'ارجاع به سرپرست',
  RESOLVED: 'حل شد',
  CLOSED: 'بسته شد',
}

/** PRD §8.1 categories, plus «کیف پول» from the design form (additive, DECISIONS 2026-12-17). */
export const TICKET_CATEGORIES = ['not_delivered', 'wrong_player_id', 'payment', 'kyc', 'redemption', 'refund', 'wallet', 'other'] as const
export type TicketCategory = (typeof TICKET_CATEGORIES)[number]
export const TICKET_CATEGORY_FA: Record<TicketCategory, string> = {
  not_delivered: 'سفارش نرسیده',
  wrong_player_id: 'آی‌دی بازیکن اشتباه',
  payment: 'مشکل پرداخت',
  kyc: 'احراز هویت',
  redemption: 'مشکل استفاده از کد',
  refund: 'برگشت وجه',
  wallet: 'کیف پول',
  other: 'سایر',
}

export const TICKET_PRIORITIES = ['low', 'normal', 'high', 'urgent'] as const
export type TicketPriority = (typeof TICKET_PRIORITIES)[number]
export const TICKET_PRIORITY_FA: Record<TicketPriority, string> = { low: 'کم', normal: 'عادی', high: 'بالا', urgent: 'فوری' }
/** High and urgent tickets notify staff when they are opened. */
export const isPriority = (p: TicketPriority) => p === 'high' || p === 'urgent'

/** Server-side priority of a new customer ticket: money or a missing delivery on a linked order is high. */
export function initialPriority(category: TicketCategory, hasOrder: boolean): TicketPriority {
  if (hasOrder && (category === 'not_delivered' || category === 'payment' || category === 'refund' || category === 'wrong_player_id')) return 'high'
  return 'normal'
}

export const bumpPriority = (p: TicketPriority): TicketPriority => (p === 'low' ? 'normal' : p === 'normal' ? 'high' : 'urgent')

/** Configurable support policy (app_settings `support_policy`, `settings` permission). Numbers are review-required samples. */
export interface SupportPolicy {
  /** Tehran local hours [start, end) when agents answer; outside them the first-response clock starts at the next opening. */
  hours: { start: number; end: number }
  firstResponseMinutes: Record<TicketPriority, number>
  resolutionHours: Record<TicketPriority, number>
  note: string
}
export const DEFAULT_SUPPORT_POLICY: SupportPolicy = {
  hours: { start: 9, end: 24 },
  firstResponseMinutes: { low: 24 * 60, normal: 4 * 60, high: 30, urgent: 15 },
  resolutionHours: { low: 72, normal: 48, high: 24, urgent: 8 },
  note: 'هر روز ۹ تا ۲۴ (نمونه). پاسخ تیکت را با پیامک هم خبر می‌دهیم.',
}

/** Iran has had no daylight saving time since 2022: Tehran is UTC+03:30 all year. */
const TEHRAN_OFFSET_MS = 210 * 60_000

/** Is `at` inside the support hours (Tehran)? */
export function inSupportHours(hours: SupportPolicy['hours'], at: Date): boolean {
  const t = new Date(at.getTime() + TEHRAN_OFFSET_MS)
  const h = t.getUTCHours() + t.getUTCMinutes() / 60
  return h >= hours.start && h < hours.end
}

/** The moment the first-response clock starts: now inside the hours, else the next opening (Tehran). */
export function clockStart(hours: SupportPolicy['hours'], at: Date): Date {
  if (hours.end - hours.start >= 24 || inSupportHours(hours, at)) return at
  const t = new Date(at.getTime() + TEHRAN_OFFSET_MS)
  const open = Date.UTC(t.getUTCFullYear(), t.getUTCMonth(), t.getUTCDate(), hours.start) - TEHRAN_OFFSET_MS
  return new Date(open > at.getTime() ? open : open + 86_400_000)
}

/** SLA deadlines of a ticket opened (or reopened) at `at`. */
export function slaDeadlines(policy: SupportPolicy, priority: TicketPriority, at: Date) {
  const start = clockStart(policy.hours, at)
  return {
    firstResponseDueAt: new Date(start.getTime() + policy.firstResponseMinutes[priority] * 60_000),
    resolutionDueAt: new Date(start.getTime() + policy.resolutionHours[priority] * 3_600_000),
  }
}

/** Curated FAQ (approved help content; the copy of the design board). Review-required until the owner signs it off. */
export const SUPPORT_FAQ: readonly { q: string; a: string }[] = [
  { q: 'سفارشم چقدر طول می‌کشد؟', a: 'زمان انجام به بازی و بسته بستگی دارد. وضعیت هر ردیف را در جزئیات سفارش می‌بینید.' },
  { q: 'اگر سفارش انجام نشود چه می‌شود؟', a: 'مبلغ آن ردیف به کیف پول شما برمی‌گردد و در خرید بعدی قابل استفاده است.' },
  { q: 'چرا برای این خرید احراز خواسته شد؟', a: 'وقتی مبلغ یک خرید یا مجموع خریدهای حساب از سقف تعیین‌شده بگذرد، احراز لازم می‌شود.' },
]

/** Canned-text variables (stage notes F-UI-03): only these four, rendered per ticket on the server. */
export const CANNED_VARIABLES = ['{شماره سفارش}', '{ردیف}', '{بسته}', '{مبلغ}'] as const

/** Only the four variables, balanced braces. */
export function cannedBodyValid(body: string): boolean {
  const stripped = CANNED_VARIABLES.reduce((s, v) => s.split(v).join(''), body)
  return !/[{}]/.test(stripped)
}

/** Attachments (PRD §8.1 screenshots): images only, sniffed by magic bytes on the server. */
export const ATTACHMENT_MAX_BYTES = 1024 * 1024
export const ATTACHMENTS_PER_TICKET = 5
export const ATTACHMENT_TYPES = ['image/png', 'image/jpeg', 'image/webp'] as const
