// BIXY-02 catalog contracts: games, packages (SKUs), order fields, suppliers, compliance reviews, batches.
// Money crosses the API as integer strings: IRR (rial) for prices and IRR costs, US cents for USD costs.
// The UI shows toman (1 toman = 10 IRR) and labels the unit on every amount.
import { toLatinDigits } from './digits'

export const FULFILLMENT_TYPES = ['code', 'player_topup', 'manual'] as const
export type FulfillmentType = (typeof FULFILLMENT_TYPES)[number]
export const FULFILLMENT_LABELS_FA: Record<FulfillmentType, string> = {
  code: 'کد شارژ (تحویل کد)',
  player_topup: 'شارژ با آی‌دی بازی',
  manual: 'تحویل دستی همکار',
}

export const PLATFORMS = ['mobile', 'pc', 'console'] as const
export type Platform = (typeof PLATFORMS)[number]
export const PLATFORM_LABELS_FA: Record<Platform, string> = { mobile: 'موبایل', pc: 'کامپیوتر', console: 'کنسول' }

export const REGIONS = ['global', 'middle_east', 'turkey', 'europe', 'usa', 'asia'] as const
export type Region = (typeof REGIONS)[number]
export const REGION_LABELS_FA: Record<Region, string> = {
  global: 'همه‌ی مناطق (گلوبال)',
  middle_east: 'خاورمیانه',
  turkey: 'ترکیه',
  europe: 'اروپا',
  usa: 'آمریکا',
  asia: 'آسیا',
}

export const GAME_STATUSES = ['draft', 'published', 'hidden'] as const
export type GameStatus = (typeof GAME_STATUSES)[number]

/** «رمز» (secret) is UI only until PRD-01 changes IMPLEMENTATION_DECISIONS line 22: the server refuses it. */
export const FIELD_TYPES = ['text', 'number', 'choice', 'secret'] as const
export type FieldType = (typeof FIELD_TYPES)[number]
export const STORED_FIELD_TYPES = ['text', 'number', 'choice'] as const

export const PACKAGE_TAGS = ['none', 'bestseller', 'new'] as const

/** Why a package is not for sale (computed on every read, so an expired review closes sale without a job). */
export const GATE_REASONS = [
  'DEMO',
  'GAME_NOT_PUBLISHED',
  'NOT_LISTED',
  'NO_APPROVAL',
  'APPROVAL_EXPIRED',
  'METHOD_NOT_APPROVED',
  'REGION_NOT_APPROVED',
  'PLATFORM_NOT_APPROVED',
  'PSP_NOT_ACCEPTED',
  'SUPPLIER_SUSPENDED',
  'NO_PLAYER_FIELD',
  'NO_PRICE',
  'PRICE_PAUSED',
  'SALE_OFF',
  'OUT_OF_STOCK',
  'CHECKOUT_CLOSED',
] as const
export type GateReason = (typeof GATE_REASONS)[number]
export const GATE_REASON_FA: Record<GateReason, string> = {
  DEMO: 'نمونه‌ی نمایشی است و فروخته نمی‌شود.',
  GAME_NOT_PUBLISHED: 'بازی منتشر نشده است.',
  NOT_LISTED: 'بسته برای فروش ثبت نشده است.',
  NO_APPROVAL: 'بررسی تأمین‌کننده، ناشر و درگاه تأیید نشده است.',
  APPROVAL_EXPIRED: 'مهلت بررسی تمام شده است؛ بررسی تازه لازم است.',
  METHOD_NOT_APPROVED: 'روش تحویل بسته با روش تأییدشده یکی نیست.',
  REGION_NOT_APPROVED: 'منطقه‌ی بسته در بررسی تأیید نشده است.',
  PLATFORM_NOT_APPROVED: 'پلتفرم بسته در بررسی تأیید نشده است.',
  PSP_NOT_ACCEPTED: 'پذیرش درگاه پرداخت برای این دسته ثبت نشده است.',
  SUPPLIER_SUSPENDED: 'تأمین‌کننده غیرفعال است.',
  NO_PLAYER_FIELD: 'شارژ با آی‌دی یک فیلد اجباری آی‌دی بازی می‌خواهد.',
  NO_PRICE: 'قیمت فروش ثبت نشده است.',
  // D2: a stale dollar with «توقف فروش» on stops its packages; manual and «ثابت» packages keep selling.
  PRICE_PAUSED: 'قیمت این بسته فعلاً در دسترس نیست.',
  SALE_OFF: 'فروش بسته خاموش است.',
  OUT_OF_STOCK: 'ناموجود',
  CHECKOUT_CLOSED: 'فروش در این محیط بسته است.',
}
/** Reasons that only a compliance review can clear (the listing gate); the rest are operational. */
export const COMPLIANCE_REASONS: readonly GateReason[] = [
  'DEMO',
  'NO_APPROVAL',
  'APPROVAL_EXPIRED',
  'METHOD_NOT_APPROVED',
  'REGION_NOT_APPROVED',
  'PLATFORM_NOT_APPROVED',
  'PSP_NOT_ACCEPTED',
  'SUPPLIER_SUSPENDED',
  'NO_PLAYER_FIELD',
]

/** Folds Arabic ي/ى/ك to Persian ی/ک, case, spaces, dashes and ZWNJ, so «پابجي» finds «پابجی موبایل». */
export const foldSearch = (s: string) =>
  s.normalize('NFKC').toLowerCase().replace(/[يى]/g, 'ی').replace(/ك/g, 'ک').replace(/[\s‌‍-]+/g, '')

// ---- money -------------------------------------------------------------------------------------------

/** "4.99" (Persian digits allowed) → 499n at scale 2; null if not a non-negative decimal with ≤ scale places. */
export function parseDecimal(input: string, scale: number): bigint | null {
  const s = toLatinDigits(input.trim())
  const m = /^(\d{1,15})(?:\.(\d+))?$/.exec(s)
  if (!m || (m[2]?.length ?? 0) > scale) return null
  return BigInt(m[1]!) * 10n ** BigInt(scale) + BigInt((m[2] ?? '').padEnd(scale, '0') || '0')
}

/** num/den as a decimal string with `scale` places, rounded half up (den > 0). */
export function divDecimal(num: bigint, den: bigint, scale: number): string {
  if (den <= 0n) throw new RangeError('divisor must be positive')
  const f = 10n ** BigInt(scale)
  const q = (num * f * 2n + den) / (den * 2n)
  const whole = q / f
  return scale ? `${whole}.${(q % f).toString().padStart(scale, '0')}` : `${whole}`
}

export const IRR_PER_TOMAN = 10n

// ---- order fields ------------------------------------------------------------------------------------

export interface OrderFieldDef {
  key: string
  label: string
  type: FieldType
  required: boolean
  help?: string | null
  minLength: number | null
  maxLength: number | null
  options: string[]
  /** null = every package of the game. */
  packageIds: string[] | null
}
export type FieldIssueCode = 'UNKNOWN' | 'REQUIRED' | 'FORMAT' | 'LENGTH' | 'CHOICE' | 'NOT_ACCEPTED'
export interface FieldIssue { key: string; code: FieldIssueCode }

export const fieldsForPackage = (fields: OrderFieldDef[], packageId: string, fulfillment: FulfillmentType) =>
  // A code is delivered to the account, so it needs no game identifiers (PRD §3.2: collect only what the method needs).
  fulfillment === 'code' ? [] : fields.filter((f) => !f.packageIds || f.packageIds.includes(packageId))

const CONTROL = /[\p{Cc}\p{Cf}]/u
const DEFAULT_MAX = 64

/**
 * Checks the customer's identifiers for one package: unknown keys (over-specified), missing required, type,
 * length and choice. Secret values are never accepted. Returns normalised values (trimmed, Latin digits).
 */
export function checkOrderFields(
  fields: OrderFieldDef[],
  packageId: string,
  fulfillment: FulfillmentType,
  values: Record<string, unknown>,
): { values: Record<string, string>; issues: FieldIssue[] } {
  const applicable = fieldsForPackage(fields, packageId, fulfillment)
  const byKey = new Map(applicable.map((f) => [f.key, f]))
  const issues: FieldIssue[] = []
  const out: Record<string, string> = {}
  for (const key of Object.keys(values)) if (!byKey.has(key)) issues.push({ key, code: 'UNKNOWN' })
  for (const f of applicable) {
    const raw = values[f.key]
    if (f.type === 'secret') {
      if (raw != null && raw !== '') issues.push({ key: f.key, code: 'NOT_ACCEPTED' })
      continue
    }
    const v = typeof raw === 'string' ? toLatinDigits(raw.trim()) : raw == null ? '' : null
    if (v === null) {
      issues.push({ key: f.key, code: 'FORMAT' })
      continue
    }
    if (!v) {
      if (f.required) issues.push({ key: f.key, code: 'REQUIRED' })
      continue
    }
    if (CONTROL.test(v) || (f.type === 'number' && !/^\d+$/.test(v))) issues.push({ key: f.key, code: 'FORMAT' })
    else if (v.length < (f.minLength ?? 1) || v.length > (f.maxLength ?? DEFAULT_MAX)) issues.push({ key: f.key, code: 'LENGTH' })
    else if (f.type === 'choice' && !f.options.includes(v)) issues.push({ key: f.key, code: 'CHOICE' })
    else out[f.key] = v
  }
  return { values: out, issues }
}

// ---- responses (plain types; the server builds them, the web reads them) -------------------------------

export type Availability = 'in_stock' | 'low' | 'out_of_stock'
export interface PublicPackage {
  id: string
  label: string
  unitName: string
  platform: Platform
  region: Region
  fulfillmentType: FulfillmentType
  etaMinutes: number
  regionLocked: boolean
  restrictions: string | null
  /** IRR integer string, or null (no price yet). */
  priceIrr: string | null
  tag: (typeof PACKAGE_TAGS)[number]
  note: string | null
  availability: Availability
  purchasable: boolean
  /** Operational reasons only (stock, price, sale off, demo); compliance details stay in the admin. */
  reasons: GateReason[]
  fields: OrderFieldDef[]
}
export interface PublicGame {
  id: string
  slug: string
  nameFa: string
  nameEn: string
  publisher: string | null
  unitName: string
  categories: string[]
  platforms: Platform[]
  regions: Region[]
  image: string | null
  isDemo: boolean
}
export interface PublicGameDetail extends PublicGame {
  deliveryNote: string | null
  about: string | null
  packages: PublicPackage[]
}
export interface GamesPage { games: PublicGame[]; page: number; pageSize: number; total: number }
export interface Category { slug: string; titleFa: string }
