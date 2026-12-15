// BIXY-05 request schemas (zod): cart, orders, payments, provider callbacks, fulfilment, refunds.
import { z } from 'zod'
import { MOCK_OUTCOMES, ORDER_TABS } from './orders'

const BAD_CHAR = /(?!‌)[\p{Cc}\p{Cf}]/u
const text = (max: number) =>
  z.string().trim().min(1).max(max).refine((v) => !BAD_CHAR.test(v), 'bad characters').transform((v) => v.normalize('NFC'))
const optText = (max: number) => z.union([text(max), z.literal('').transform(() => null), z.null()]).optional()

/** Game-account identifiers of one cart row (checked against the package's order fields on the server). */
const fieldValues = z.record(z.string().max(40), z.string().max(200)).refine((r) => Object.keys(r).length <= 20, 'too many fields')

export const cartLineBody = z.strictObject({ packageId: z.uuid(), quantity: z.number().int().min(1).max(10).default(1), fields: fieldValues.default({}) })
export const cartLineUpdateBody = z.strictObject({ quantity: z.number().int().min(1).max(10).optional(), fields: fieldValues.optional() })
export const orderCreateBody = z.strictObject({ quoteId: z.uuid() })
export const paymentStartBody = z.strictObject({ orderId: z.uuid() })
export const mockCompleteBody = z.strictObject({ outcome: z.enum(MOCK_OUTCOMES) })

/** Signed provider callback (mock contract; a real PSP adapter maps its own format onto this). */
export const paymentCallbackBody = z.strictObject({
  eventId: z.string().min(8).max(100),
  authority: z.string().min(8).max(100),
  kind: z.enum(['payment', 'chargeback']).default('payment'),
  status: z.enum(['OK', 'NOK']).optional(),
})

export const deliverBody = z.strictObject({ reference: optText(200), note: optText(400) })
export const failBody = z.strictObject({ reason: text(300) })
export const assignBody = z.strictObject({ staffId: z.uuid() })
export const reasonBody = z.strictObject({ reason: text(400) })
export const noteBody = z.strictObject({ note: optText(400) })
export const refundPolicyBody = z.strictObject({ deliveredRefundable: z.boolean(), note: text(400) })
export const adminOrdersQuery = z.object({
  tab: z.enum(ORDER_TABS).default('all'),
  page: z.coerce.number().int().min(1).max(1000).default(1),
  customer: z.string().max(20).optional(),
})
export const queueQuery = z.object({ tab: z.enum(['queue', 'mine', 'followup', 'done']).default('queue') })
