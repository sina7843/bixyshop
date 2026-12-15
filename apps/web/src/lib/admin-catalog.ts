// BIXY-02 admin catalog: response shapes of /api/admin/products|packages|suppliers|inventory and toman ↔ IRR helpers.
// The API speaks IRR (integer strings); admin inputs and tables show toman (1 toman = 10 IRR), always labelled.
import { toLatinDigits, type FulfillmentType, type GateReason, type OrderFieldDef, type Platform, type PublicPackage, type Region } from '@bixyshop/shared'

export interface AdminGame {
  id: string
  slug: string
  nameFa: string
  nameEn: string
  unitName: string
  categories: string[]
  platforms: Platform[]
  regions: Region[]
  status: 'draft' | 'published' | 'hidden'
  isDemo: boolean
  artworkPermissionRef: string | null
  packageCount?: number
}
export interface AdminPackage extends PublicPackage {
  gameId: string
  priceMode: 'fixed' | 'usd'
  usdCents: string | null
  dollarName: string | null
  profitPercentBp: number | null
  profitFixedIrr: string | null
  available: boolean
  listed: boolean
  stock: number
  lowStock: boolean
  lowStockThreshold: number
  reasons: GateReason[]
  complianceReasons: GateReason[]
  approvedReviewId: string | null
  /** Only this supplier's batches count as stock. */
  approvedSupplierId: string | null
  reviewDueAt: string | null
}
export interface AdminField extends OrderFieldDef { id: string; sort: number }
export interface Supplier { id: string; name: string; kind: 'publisher' | 'distributor' | 'reseller'; contactRef: string | null; provenance: string; status: 'active' | 'suspended' }
export interface Review {
  id: string
  supplierId: string
  publisherTermsRef: string
  evidenceRef: string
  supplyPath: string
  fulfillmentType: FulfillmentType
  regions: Region[]
  platforms: Platform[]
  pspCategoryAccepted: boolean
  pspRef: string | null
  restrictions: string | null
  reviewDueAt: string
  status: 'pending' | 'approved' | 'rejected' | 'revoked'
  submittedBy: string
  submittedAt: string
  decidedBy: string | null
  decidedAt: string | null
  decisionNote: string | null
}
export interface Batch {
  id: string
  supplierId: string
  supplierName: string | null
  currency: 'USD' | 'IRR'
  amountPaid: string
  fees: string
  unitsReceived: number
  unitsAvailable: number
  unitsReserved: number
  unitCost: string
  invoiceRef: string
  region: Region
  purchasedAt: string
}
export interface Unit { id: string; batchId: string; status: 'available' | 'reserved' | 'delivered' | 'void'; createdAt: string }

/** Whole-toman input (Persian digits allowed) → IRR string; null when not a whole non-negative number. */
export function tomanToIrr(input: string): string | null {
  const s = toLatinDigits(input.trim()).replace(/[,٬]/g, '')
  return /^\d{1,14}$/.test(s) ? (BigInt(s) * 10n).toString() : null
}
/** IRR string → toman string for formatToman (an IRR amount that is not a whole toman keeps its rial digits out). */
export const irrToTomanString = (irr: string | null | undefined) => (irr && /^\d+$/.test(irr) && BigInt(irr) % 10n === 0n ? (BigInt(irr) / 10n).toString() : '')

export const STATUS_FA = { draft: 'پیش‌نویس', published: 'فعال', hidden: 'پنهان' } as const
export const REVIEW_STATUS_FA = { pending: 'در انتظار تأیید', approved: 'تأییدشده', rejected: 'ردشده', revoked: 'لغوشده' } as const
export const UNIT_STATUS_FA = { available: 'موجود', reserved: 'رزرو', delivered: 'تحویل‌شده', void: 'باطل' } as const
export const SUPPLIER_KIND_FA = { publisher: 'ناشر', distributor: 'توزیع‌کننده', reseller: 'فروشنده‌ی مجاز' } as const

/** Field types as the admin form names them (V-04). */
export const FIELD_TYPE_FA: Record<'text' | 'number' | 'secret' | 'choice', string> = { text: 'متن', number: 'عدد', secret: 'رمز', choice: 'انتخابی' }
export const fieldTypeOf = (fa: string) => (Object.entries(FIELD_TYPE_FA).find(([, v]) => v === fa)?.[0] ?? 'text') as keyof typeof FIELD_TYPE_FA

export const faDate = (iso: string | null | undefined) => (iso ? new Date(iso).toLocaleDateString('fa-IR-u-ca-persian', { dateStyle: 'medium' }) : '—')
