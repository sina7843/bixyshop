// BIXY-05 order lifecycle (PRD §4.2): states, the authorised transitions, line (fulfilment job) states, payment
// states and their Persian labels. Plain module (no zod) so the web can import it.

export const ORDER_STATUSES = [
  'DRAFT',
  'QUOTED',
  'KYC_REQUIRED',
  'REVIEW_REQUIRED',
  'PAYMENT_PENDING',
  'PAID',
  'FULFILLMENT_PENDING',
  'FULFILLING',
  'DELIVERED',
  'COMPLETED',
  'PAYMENT_FAILED',
  'QUOTE_EXPIRED',
  'CANCELLED',
  'FULFILLMENT_FAILED',
  'REFUND_PENDING',
  'REFUNDED',
  'DISPUTED',
] as const
export type OrderStatus = (typeof ORDER_STATUSES)[number]

/** After payment: the states the order moves between while its lines are fulfilled, refunded or disputed. */
const AFTER_PAID = ['FULFILLMENT_PENDING', 'FULFILLING', 'DELIVERED', 'FULFILLMENT_FAILED', 'REFUND_PENDING', 'REFUNDED', 'DISPUTED'] as const
const others = (s: OrderStatus) => AFTER_PAID.filter((x) => x !== s)

/**
 * The only allowed moves. PAID is reachable only from PAYMENT_PENDING (verified provider proof), and nothing
 * before PAID can reach a fulfilment state, so an unpaid or unverified order can never be delivered.
 */
export const ORDER_TRANSITIONS: Record<OrderStatus, readonly OrderStatus[]> = {
  DRAFT: ['QUOTED'],
  QUOTED: ['KYC_REQUIRED', 'REVIEW_REQUIRED', 'PAYMENT_PENDING', 'CANCELLED', 'QUOTE_EXPIRED'],
  KYC_REQUIRED: ['REVIEW_REQUIRED', 'PAYMENT_PENDING', 'CANCELLED', 'QUOTE_EXPIRED'],
  REVIEW_REQUIRED: ['KYC_REQUIRED', 'PAYMENT_PENDING', 'CANCELLED', 'QUOTE_EXPIRED'],
  PAYMENT_PENDING: ['PAID', 'PAYMENT_FAILED', 'CANCELLED', 'QUOTE_EXPIRED'],
  PAYMENT_FAILED: ['PAYMENT_PENDING', 'CANCELLED', 'QUOTE_EXPIRED'],
  PAID: ['FULFILLMENT_PENDING', 'REFUND_PENDING', 'DISPUTED'],
  FULFILLMENT_PENDING: others('FULFILLMENT_PENDING'),
  FULFILLING: others('FULFILLING'),
  FULFILLMENT_FAILED: others('FULFILLMENT_FAILED'),
  REFUND_PENDING: others('REFUND_PENDING'),
  DISPUTED: others('DISPUTED'),
  DELIVERED: ['COMPLETED', 'REFUND_PENDING', 'REFUNDED', 'DISPUTED'],
  COMPLETED: ['REFUND_PENDING', 'DISPUTED'],
  QUOTE_EXPIRED: [],
  CANCELLED: [],
  REFUNDED: [],
}
export const canTransition = (from: OrderStatus, to: OrderStatus) => ORDER_TRANSITIONS[from].includes(to)

/** Unpaid and still open: at most one per customer (partial unique index). */
export const OPEN_UNPAID: readonly OrderStatus[] = ['KYC_REQUIRED', 'REVIEW_REQUIRED', 'PAYMENT_PENDING', 'PAYMENT_FAILED']
export const KYC_HELD: readonly OrderStatus[] = ['KYC_REQUIRED', 'REVIEW_REQUIRED']

/** One line = one package for one game account; it is also the line's fulfilment job. */
export const LINE_STATUSES = ['awaiting_payment', 'queued', 'in_progress', 'delivered', 'failed', 'refund_pending', 'refunded', 'cancelled'] as const
export type LineStatus = (typeof LINE_STATUSES)[number]

export const PAYMENT_STATUSES = ['created', 'pending', 'unknown', 'paid', 'failed', 'expired'] as const
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number]
export const LIVE_PAYMENT: readonly PaymentStatus[] = ['created', 'pending', 'unknown']

/** How an order is paid: the bank gateway, the wallet, or the wallet first and the rest at the gateway. */
export const PAYMENT_METHODS = ['gateway', 'wallet', 'mixed'] as const
export type PaymentMethod = (typeof PAYMENT_METHODS)[number]

/** Mock gateway outcomes (deterministic; development and tests only). */
export const MOCK_OUTCOMES = ['success', 'failed', 'cancel', 'pending', 'unknown', 'payer_mismatch', 'wrong_amount'] as const
export type MockOutcome = (typeof MOCK_OUTCOMES)[number]

export const ORDER_STATUS_FA: Record<OrderStatus, string> = {
  DRAFT: 'پیش‌نویس',
  QUOTED: 'پیش‌فاکتور',
  KYC_REQUIRED: 'در انتظار احراز',
  REVIEW_REQUIRED: 'در انتظار بررسی همکار',
  PAYMENT_PENDING: 'در انتظار پرداخت',
  PAID: 'پرداخت‌شده',
  FULFILLMENT_PENDING: 'در صف انجام',
  FULFILLING: 'در حال انجام',
  DELIVERED: 'انجام‌شده',
  COMPLETED: 'بسته‌شده',
  PAYMENT_FAILED: 'پرداخت ناموفق',
  QUOTE_EXPIRED: 'مهلت پرداخت تمام شد',
  CANCELLED: 'لغوشده',
  FULFILLMENT_FAILED: 'نیازمند پیگیری',
  REFUND_PENDING: 'در انتظار برگشت وجه',
  REFUNDED: 'برگشت وجه شد',
  DISPUTED: 'اعتراض بانکی',
}

export const LINE_STATUS_FA: Record<LineStatus, string> = {
  awaiting_payment: 'منتظر پرداخت',
  queued: 'در صف انجام',
  in_progress: 'در حال انجام',
  delivered: 'واریز شد',
  failed: 'نیازمند پیگیری',
  refund_pending: 'در انتظار برگشت وجه',
  refunded: 'برگشت وجه شد',
  cancelled: 'لغو شد',
}

export const PAYMENT_STATUS_FA: Record<PaymentStatus, string> = {
  created: 'در انتظار درگاه',
  pending: 'در انتظار تأیید بانک',
  unknown: 'در انتظار پاسخ درگاه',
  paid: 'پرداخت تأییدشده',
  failed: 'ناموفق',
  expired: 'منقضی',
}

/** Admin order list tabs (PRD §7 queue filters + the design's tabs). */
export const ORDER_TABS = ['all', 'unpaid', 'kyc', 'queue', 'followup', 'overdue', 'refund', 'disputed', 'done'] as const
export type OrderTab = (typeof ORDER_TABS)[number]

export interface OrderLineDto {
  id: string
  lineNo: number
  packageId: string
  gameName: string
  label: string
  fulfillmentType: 'code' | 'player_topup' | 'manual'
  quantity: number
  unitPriceIrr: string
  lineTotalIrr: string
  fields: { key: string; label: string; value: string }[]
  status: LineStatus
  updatedAt: string
  deliveredAt: string | null
  /** Code lines: the codes can still be shown once to the buyer. */
  codeAvailable: boolean
  codeShownAt: string | null
}
export interface PaymentDto {
  id: string
  status: PaymentStatus
  /** Paid at the gateway; the wallet share of the same attempt is separate. */
  amountIrr: string
  walletIrr: string
  refId: string | null
  createdAt: string
  verifiedAt: string | null
}
export interface OrderEventDto {
  kind: string
  titleFa: string
  lineNo: number | null
  at: string
}
export interface OrderDto {
  id: string
  number: number
  status: OrderStatus
  currency: 'IRR'
  subtotalIrr: string
  feesIrr: string
  taxIrr: string
  totalIrr: string
  quoteId: string
  requiredLevel: number
  createdAt: string
  expiresAt: string | null
  paidAt: string | null
  held: boolean
  lines: OrderLineDto[]
  payments: PaymentDto[]
  refunds: { id: string; lineNo: number | null; amountIrr: string; status: string; createdAt: string }[]
  events: OrderEventDto[]
}
export interface CartLineDto {
  id: string
  packageId: string
  gameSlug: string
  gameName: string
  label: string
  image: string | null
  quantity: number
  fields: { key: string; label: string; value: string }[]
  /** Today's price (the quote is what the customer pays). */
  unitPriceIrr: string | null
}
