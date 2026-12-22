// BIXY-05 client: cart, orders, payments, fulfilment queue, refunds and wallet. The server decides every state;
// the browser maps them to the design chips and formats IRR as toman («تومان», 1 toman = 10 IRR).
import { LINE_STATUS_FA, ORDER_STATUS_FA, type CartLineDto, type LineStatus, type OrderDto, type OrderLineDto, type OrderStatus, type PaymentMethod, type QuoteDto } from '@bixyshop/shared'
import type { DeliveryFulfillmentStatus, DeliveryPaymentStatus } from '@/ds/DeliveryRow.vue'
import { api } from './api'

export type { OrderDto, OrderLineDto, CartLineDto }

// ---- customer ------------------------------------------------------------------------------------------------
export const cartGet = () => api<{ lines: CartLineDto[] }>('/api/cart')
export const cartAdd = (packageId: string, fields: Record<string, string>, quantity = 1) => api<{ lines: CartLineDto[] }>('/api/cart/lines', { method: 'POST', body: { packageId, quantity, fields } })
export const cartRemove = (id: string) => api<{ lines: CartLineDto[] }>(`/api/cart/lines/${id}`, { method: 'DELETE' })
export const cartQuote = () => api<{ quote: QuoteDto }>('/api/cart/quote', { method: 'POST' })
export const quoteConfirm = (id: string) => api<{ quote: QuoteDto }>(`/api/checkout/quote/${id}/confirm`, { method: 'POST' })
export const orderCreate = (quoteId: string) => api<{ order: OrderDto }>('/api/orders', { method: 'POST', body: { quoteId } })
export const ordersList = (page = 1) => api<{ orders: OrderDto[]; page: number; pages: number; total: number }>(`/api/orders?page=${page}`)
export const orderGet = (id: string) => api<{ order: OrderDto }>(`/api/orders/${id}`)
export const orderResume = (id: string) => api<{ order: OrderDto }>(`/api/orders/${id}/resume`, { method: 'POST' })
/** Without `method` the server continues the live attempt, or keeps the split of the last one. */
export const paymentStart = (orderId: string, method?: PaymentMethod) => api<{ paymentId: string; redirectUrl: string }>('/api/payments/start', { method: 'POST', body: { orderId, method } })
export interface PaymentStatusDto {
  payment: { id: string; status: 'created' | 'pending' | 'unknown' | 'paid' | 'failed' | 'expired'; amountIrr: string; walletIrr: string; refId: string | null; verifiedAt: string | null; createdAt: string }
  /** Null for a wallet top-up. */
  order: { id: string; number: number; status: OrderStatus } | null
}
export const paymentStatus = (id: string) => api<PaymentStatusDto>(`/api/payments/${id}`)
export const paymentRecheck = (id: string) => api<PaymentStatusDto>(`/api/payments/${id}/recheck`, { method: 'POST' })
export const mockGateway = (authority: string) => api<{ mock: true; paymentId: string | null; amountIrr: string; merchantRef: string; expiresAt: string; done: boolean }>(`/api/payments/mock/${authority}`)
export const mockComplete = (authority: string, outcome: string) => api<{ redirect: string }>(`/api/payments/mock/${authority}/complete`, { method: 'POST', body: { outcome } })
export const revealCode = (orderId: string, lineNo: number) => api<{ codes: string[] }>(`/api/orders/${orderId}/lines/${lineNo}/code`, { method: 'POST' })
export interface WalletTx { id: string; kind: string; kindFa: string; status: string; amountIrr: string; balanceAfterIrr: string; orderId: string | null; createdAt: string; phone?: string; reason?: string | null }
export const walletGet = () => api<{ balanceIrr: string; topup: { minIrr: string; maxIrr: string | null }; transactions: WalletTx[] }>('/api/account/wallet')
export const topupStart = (amountToman: number) => api<{ paymentId: string; redirectUrl: string }>('/api/account/wallet/topups', { method: 'POST', body: { amountIrr: String(BigInt(amountToman) * 10n) } })
const asStatus = (r: Pick<PaymentStatusDto, 'payment'>): PaymentStatusDto => ({ payment: r.payment, order: null })
export const topupStatus = async (id: string) => asStatus(await api(`/api/account/wallet/topups/${id}`))
export const topupRecheck = async (id: string) => asStatus(await api(`/api/account/wallet/topups/${id}/recheck`, { method: 'POST' }))
/** The bank page (mock or real) or our own result page. */
export const isOwnPage = (url: string) => url.startsWith('/')

/**
 * Pays the customer's cart: a fresh quote, then the order (KYC gate + stock hold on the server), then the gateway,
 * the wallet or both. The verification detour carries the chosen method (`pay`).
 * Returns where to go next; the browser is never told a payment succeeded, the result page asks the server.
 */
export async function checkoutCart(quoteId?: string, method: PaymentMethod = 'gateway'): Promise<{ to: string; order: OrderDto }> {
  const id = quoteId ?? (await cartQuote()).quote.id
  const { order } = await orderCreate(id)
  if (order.status === 'KYC_REQUIRED' || order.status === 'REVIEW_REQUIRED') return { to: `/checkout/verify?quote=${order.quoteId}&order=${order.id}&pay=${method}`, order }
  return { to: (await paymentStart(order.id, method)).redirectUrl, order }
}

// ---- admin ---------------------------------------------------------------------------------------------------
export interface AdminOrderRow { id: string; number: number; status: OrderStatus; createdAt: string; phone: string; level: number; totalIrr: string; held: boolean; lines: { lineNo: number; label: string; gameName: string; status: LineStatus; assignee: string | null }[] }
export const adminOrders = (tab: string, page = 1, customer = '') =>
  api<{ orders: AdminOrderRow[]; page: number; pages: number; total: number; counts: Record<string, number> }>(`/api/admin/orders?tab=${tab}&page=${page}${customer ? `&customer=${encodeURIComponent(customer)}` : ''}`)
export type AdminLine = OrderLineDto & { assigneeId: string | null; attempts: number; lastError: string | null; overdue: boolean; evidence: Record<string, unknown> | null }
export interface AdminOrderDetail {
  order: Omit<OrderDto, 'lines' | 'events'> & { lines: AdminLine[]; holdReason: string | null; events: (OrderDto['events'][number] & { actorUserId: string | null; note: string | null })[] }
  customer: { id: string; phone: string; name: string | null; level: number; paidOrders: number }
  names: Record<string, string>
  me: string
}
export const adminOrder = (ref: string) => api<AdminOrderDetail>(`/api/admin/orders/${ref}`)
export const rowAction = (ref: string, row: number, action: 'claim' | 'done' | 'followup' | 'refund' | 'assign' | 'unassign', body: Record<string, unknown> = {}) =>
  api<unknown>(`/api/admin/orders/${ref}/rows/${row}/${action}`, { method: 'POST', body })
export interface QueueRow { orderId: string; number: number; lineNo: number; of: number; gameName: string; label: string; fields: { key: string; label: string; value: string }[]; status: LineStatus; held: boolean; assignee: { id: string; name: string; me: boolean } | null; level: number; overdue: boolean; updatedAt: string; paidAt: string | null }
export const adminQueue = (tab: 'queue' | 'mine' | 'followup' | 'done') => api<{ rows: QueueRow[]; counts: { queue: number; mine: number; followup: number; done: number } }>(`/api/admin/queue?tab=${tab}`)
export interface RefundRow { id: string; number: number; phone: string; lineNo: number | null; label: string | null; amountIrr: string; reason: string; status: string; mine: boolean; createdAt: string; decidedAt: string | null }
export const adminRefunds = (status: 'requested' | 'decided') => api<{ refunds: RefundRow[] }>(`/api/admin/refunds?status=${status}`)
export const refundDecide = (id: string, decision: 'approve' | 'reject', reason?: string) =>
  api<unknown>(`/api/admin/refunds/${id}/${decision}`, { method: 'POST', body: decision === 'reject' ? { reason } : {} })
export const adminWalletTx = () => api<{ transactions: WalletTx[] }>('/api/admin/wallet/transactions')

// ---- design-chip mapping -------------------------------------------------------------------------------------
const PAID: OrderStatus[] = ['PAID', 'FULFILLMENT_PENDING', 'FULFILLING', 'DELIVERED', 'COMPLETED', 'FULFILLMENT_FAILED', 'REFUND_PENDING', 'DISPUTED']
export function paymentChip(status: OrderStatus, payments: { status: string }[] = []): DeliveryPaymentStatus {
  if (status === 'REFUNDED') return 'refunded'
  if (PAID.includes(status)) return 'confirmed'
  if (status === 'PAYMENT_FAILED' || status === 'CANCELLED' || status === 'QUOTE_EXPIRED') return 'failed'
  return payments.at(-1)?.status === 'unknown' ? 'unknown' : 'pending'
}
/** null (QA-28, D3): an unpaid row is not in the queue, so it has no fulfilment chip. */
export function lineChip(s: LineStatus): DeliveryFulfillmentStatus | null {
  return ({ awaiting_payment: null, queued: 'queue', in_progress: 'progress', failed: 'followup', refund_pending: 'followup', delivered: 'done', refunded: 'canceled', cancelled: 'canceled' } as const)[s]
}
/** Whole-order fulfilment chip (D36: refunded/cancelled count as finished). */
export function orderChip(lines: { status: LineStatus }[]): DeliveryFulfillmentStatus | null {
  if (lines.every((l) => l.status === 'awaiting_payment')) return null
  const done = lines.filter((l) => l.status === 'delivered').length
  if (lines.every((l) => l.status === 'refunded' || l.status === 'cancelled')) return 'canceled'
  if (lines.some((l) => l.status === 'failed' || l.status === 'refund_pending')) return 'followup'
  if (done === lines.length) return 'done'
  if (done > 0) return 'partial'
  return lines.some((l) => l.status === 'in_progress') ? 'progress' : 'queue'
}
/** IRR integer string → toman number for the DS money components (prices are whole toman). */
export const toman = (irr: string | null | undefined) => (irr ? Number(BigInt(irr) / 10n) : 0)
export const faWhen = (iso: string | null | undefined) =>
  iso ? new Date(iso).toLocaleString('fa-IR-u-ca-persian', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Tehran' }) : ''
export const accountOf = (l: { fields: { label: string; value: string }[] }) => l.fields.map((f) => ({ label: f.label, value: f.value, ltr: /^[\x20-\x7e]+$/.test(f.value) }))
/** System-written refund reasons (QA-15); anything else is a colleague's own text. */
export const refundReasonFa = (r: string) => (r === 'late_or_duplicate_payment' ? 'پرداخت دیرهنگام یا تکراری' : r)
export const lineUpdated = (l: { status: LineStatus; updatedAt: string }) => `${LINE_STATUS_FA[l.status]}، ${faWhen(l.updatedAt)}`
export { ORDER_STATUS_FA, LINE_STATUS_FA }
