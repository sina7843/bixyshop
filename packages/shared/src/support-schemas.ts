// BIXY-06 request schemas (zod): tickets, messages, staff actions, canned texts, support policy, contact form.
import { z } from 'zod'
import { TICKET_CATEGORIES, TICKET_PRIORITIES, TICKET_STATUSES, TICKET_PRIORITY_FA } from './support'

const BAD_CHAR = /(?!‌)[\p{Cc}\p{Cf}]/u
const NEWLINES = /[\r\n\t]/g
/** Multiline text: newlines and tabs allowed, other control/format characters (bidi overrides) refused; ZWNJ kept. */
const body = (max: number) =>
  z
    .string()
    .trim()
    .min(1)
    .max(max)
    .refine((v) => !BAD_CHAR.test(v.replace(NEWLINES, '')), 'bad characters')
    .transform((v) => v.normalize('NFC'))
const line = (max: number) => body(max).refine((v) => !/[\r\n]/.test(v), 'one line')

export const ticketCreateBody = z.strictObject({
  category: z.enum(TICKET_CATEGORIES),
  /** Order id (uuid) or number («1042»); must be the customer's own. */
  orderId: z.union([z.uuid(), z.string().regex(/^\d{1,12}$/)]).optional().nullable(),
  /** Row of that order (D20). */
  row: z.coerce.number().int().min(1).max(50).optional().nullable(),
  message: body(4000),
})
export const ticketMessageBody = z.strictObject({ body: body(4000) })
export const staffMessageBody = z.strictObject({ body: body(4000), internal: z.boolean().default(false) })
export const ticketPatchBody = z
  .strictObject({ status: z.enum(TICKET_STATUSES).optional(), priority: z.enum(TICKET_PRIORITIES).optional() })
  .refine((v) => v.status || v.priority, 'nothing to change')
export const ticketAssignBody = z.strictObject({ staffId: z.uuid().nullable() })
export const ticketsQuery = z.object({ state: z.enum(['open', 'closed']).default('open') })
export const adminTicketsQuery = z.object({
  tab: z.enum(['unanswered', 'mine', 'waiting', 'closed', 'all']).default('unanswered'),
  q: z.string().max(60).optional(),
  customer: z.string().max(20).optional(),
  page: z.coerce.number().int().min(1).max(1000).default(1),
})
export const cannedCreateBody = z.strictObject({ title: line(80), body: body(1000) })

const minutes = z.number().int().min(1).max(7 * 24 * 60)
const perPriority = <T extends z.ZodType>(t: T) => z.strictObject(Object.fromEntries(Object.keys(TICKET_PRIORITY_FA).map((k) => [k, t])) as Record<keyof typeof TICKET_PRIORITY_FA, T>)
export const supportPolicyBody = z
  .strictObject({
    hours: z.strictObject({ start: z.number().int().min(0).max(23), end: z.number().int().min(1).max(24) }),
    firstResponseMinutes: perPriority(minutes),
    resolutionHours: perPriority(z.number().int().min(1).max(30 * 24)),
    note: line(200),
  })
  .refine((p) => p.hours.end > p.hours.start, 'hours.end must be after hours.start')

/** Public contact form (guest offline message → ticket). */
export const contactBody = z.strictObject({
  name: z.union([line(60), z.literal('')]).optional(),
  /** Mobile (normalised on the server) or email, for the reply. */
  contact: line(120),
  subject: z.union([line(60), z.literal('')]).optional(),
  message: body(4000),
})
