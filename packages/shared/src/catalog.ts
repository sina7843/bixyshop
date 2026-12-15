// BIXY-02 catalog contracts: games, packages (SKUs), order fields, suppliers, compliance reviews, batches.
// Money crosses the API as integer strings: IRR (rial) for prices and IRR costs, US cents for USD costs.
// The UI shows toman (1 toman = 10 IRR) and labels the unit on every amount.
import { z } from 'zod'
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

// ---- request bodies ----------------------------------------------------------------------------------

const BAD_CHAR = /(?!‌)[\p{Cc}\p{Cf}]/u
const text = (max: number) =>
  z.string().trim().min(1).max(max).refine((v) => !BAD_CHAR.test(v), 'bad characters').transform((v) => v.normalize('NFC'))
const optText = (max: number) => z.union([text(max), z.literal('').transform(() => null), z.null()]).optional()
export const slugSchema = z.string().trim().toLowerCase().max(64).regex(/^[a-z0-9]+(-[a-z0-9]+)*$/)
const latinName = text(80).refine((v) => /^[\x20-\x7e]+$/.test(v), 'Latin letters only')
/** Integer IRR as a string (JSON boundary); toman inputs are converted by the client and labelled. */
export const irrString = z.string().regex(/^\d{1,15}$/)
const isoDate = z.iso.datetime({ offset: true }).transform((v) => new Date(v))
const uniq = <T extends z.ZodType>(item: T) => z.array(item).refine((a) => new Set(a).size === a.length, 'duplicates')

/** Slug source = the Latin name ("PUBG Mobile" → "pubg-mobile"). */
export const slugify = (v: string) => v.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 64)

export const gameCreateBody = z.strictObject({
  nameFa: text(80),
  nameEn: latinName,
  slug: slugSchema.optional(),
  publisher: optText(80),
  unitName: text(24),
  categories: uniq(slugSchema).max(4).default([]),
  platforms: uniq(z.enum(PLATFORMS)).min(1),
  regions: uniq(z.enum(REGIONS)).min(1),
  deliveryNote: optText(400),
  about: optText(2000),
  status: z.enum(GAME_STATUSES).default('draft'),
  /** Reference to the recorded logo/artwork permission (PRD §3.2); empty = the store shows its placeholder. */
  artworkPermissionRef: optText(200),
})
export const gameUpdateBody = gameCreateBody.partial().strict()

export const packageCreateBody = z.strictObject({
  label: text(40),
  unitName: optText(24),
  platform: z.enum(PLATFORMS),
  region: z.enum(REGIONS),
  fulfillmentType: z.enum(FULFILLMENT_TYPES),
  etaMinutes: z.number().int().min(0).max(60 * 24 * 14),
  regionLocked: z.boolean().default(true),
  restrictions: optText(400),
  // V-01 fields (client voice). Only «ثابت» gives a price in BIXY-02; the «از دلار» formula is BIXY-03's engine.
  priceMode: z.enum(['fixed', 'usd']).default('fixed'),
  priceIrr: irrString.nullable().optional(),
  usdCents: z.string().regex(/^\d{1,9}$/).nullable().optional(),
  dollarName: optText(40),
  profitPercentBp: z.number().int().min(0).max(100_000).nullable().optional(),
  profitFixedIrr: irrString.nullable().optional(),
  tag: z.enum(PACKAGE_TAGS).default('none'),
  note: optText(24),
  available: z.boolean().default(true),
  lowStockThreshold: z.number().int().min(0).max(100_000).default(5),
})
export const packageUpdateBody = packageCreateBody
  .partial()
  .extend({ listed: z.boolean().optional(), sort: z.number().int().min(0).max(10_000).optional() })
  .strict()

export const fieldBody = z.strictObject({
  key: z.string().trim().regex(/^[a-z][a-z0-9_]{1,31}$/).optional(),
  label: text(60),
  type: z.enum(FIELD_TYPES),
  required: z.boolean().default(true),
  help: optText(200),
  minLength: z.number().int().min(1).max(64).nullable().optional(),
  maxLength: z.number().int().min(1).max(64).nullable().optional(),
  options: uniq(text(40)).max(20).default([]),
  packageIds: uniq(z.uuid()).max(100).nullable().default(null),
})
export const fieldOrderBody = z.strictObject({ fieldIds: uniq(z.uuid()).max(50) })

export const supplierBody = z.strictObject({
  name: text(80),
  kind: z.enum(['publisher', 'distributor', 'reseller']),
  contactRef: optText(200),
  /** Where the supply comes from (contract, distributor chain): required for a compliance review. */
  provenance: text(1000),
  status: z.enum(['active', 'suspended']).default('active'),
})
export const supplierUpdateBody = supplierBody.partial().strict()

export const reviewCreateBody = z.strictObject({
  supplierId: z.uuid(),
  publisherTermsRef: text(400),
  evidenceRef: text(400),
  supplyPath: text(400),
  fulfillmentType: z.enum(FULFILLMENT_TYPES),
  regions: uniq(z.enum(REGIONS)).min(1),
  platforms: uniq(z.enum(PLATFORMS)).min(1),
  pspCategoryAccepted: z.boolean(),
  pspRef: optText(400),
  restrictions: optText(400),
  reviewDueAt: isoDate,
})
export const reviewDecisionBody = z.strictObject({ decision: z.enum(['approved', 'rejected', 'revoked']), note: optText(400) })

/** amountPaid / fees: US dollars with ≤ 2 decimals ("80.00") for USD, integer rial for IRR. */
export const batchCreateBody = z.strictObject({
  packageId: z.uuid(),
  supplierId: z.uuid(),
  currency: z.enum(['USD', 'IRR']),
  amountPaid: z.string().trim().max(20),
  fees: z.string().trim().max(20).default('0'),
  unitsReceived: z.number().int().min(1).max(100_000),
  usdIrrRate: z.string().regex(/^\d{1,9}(\.\d{1,4})?$/).nullable().optional(),
  invoiceRef: text(200),
  region: z.enum(REGIONS),
  purchasedAt: isoDate,
  expiresAt: isoDate.nullable().optional(),
  /** Redeemable codes (code packages only): exactly unitsReceived distinct codes. Encrypted, never returned. */
  codes: uniq(z.string().trim().min(4).max(200).regex(/^[\x21-\x7e]+$/)).max(100_000).optional(),
})
export const stockAdjustBody = z.strictObject({ delta: z.number().int().min(-100_000).max(100_000).refine((d) => d !== 0), reason: text(200) })
export const unitVoidBody = z.strictObject({ reason: text(200) })

export const gamesQuery = z.object({
  q: z.string().max(80).optional(),
  category: slugSchema.optional(),
  platform: z.enum(PLATFORMS).optional(),
  page: z.coerce.number().int().min(1).max(1000).default(1),
  pageSize: z.coerce.number().int().min(1).max(48).default(24),
})
export const fieldsCheckBody = z.strictObject({ values: z.record(z.string().max(40), z.unknown()) })

export type GameCreateBody = z.input<typeof gameCreateBody>
export type PackageCreateBody = z.input<typeof packageCreateBody>
export type PackageUpdateBody = z.input<typeof packageUpdateBody>
export type FieldBody = z.input<typeof fieldBody>
export type SupplierBody = z.input<typeof supplierBody>
export type ReviewCreateBody = z.input<typeof reviewCreateBody>
export type BatchCreateBody = z.input<typeof batchCreateBody>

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
