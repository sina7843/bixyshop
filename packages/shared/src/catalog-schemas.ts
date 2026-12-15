// BIXY-02 request schemas (zod). Kept apart from catalog.ts so the web bundle, which uses only the plain helpers, has no zod.
import { z } from 'zod'
import { FIELD_TYPES, FULFILLMENT_TYPES, GAME_STATUSES, PACKAGE_TAGS, PLATFORMS, REGIONS } from './catalog'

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

/** Admin code-vault list: one page of up to 500 rows, filterable by batch and status. */
export const unitsQuery = z.object({
  packageId: z.uuid(),
  batchId: z.uuid().optional(),
  status: z.enum(['available', 'reserved', 'delivered', 'void']).optional(),
  offset: z.coerce.number().int().min(0).max(1_000_000).default(0),
})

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

