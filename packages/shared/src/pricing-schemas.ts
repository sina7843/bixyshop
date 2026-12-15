// BIXY-03 request schemas (zod). Kept apart from pricing.ts so the web bundle stays free of zod.
import { z } from 'zod'
import { PRICING_MODES } from './pricing'
import { irrString } from './catalog-schemas'

const BAD_CHAR = /(?!‌)[\p{Cc}\p{Cf}]/u
const text = (max: number) =>
  z.string().trim().min(1).max(max).refine((v) => !BAD_CHAR.test(v), 'bad characters').transform((v) => v.normalize('NFC'))
const optText = (max: number) => z.union([text(max), z.literal('').transform(() => null), z.null()]).optional()
const isoDate = z.iso.datetime({ offset: true }).transform((v) => new Date(v))

/** IRR per 1 USD: positive decimal with at most 4 places (explicit unit; never an unlabelled "dollar price"). */
export const rateIrrString = z
  .string()
  .trim()
  .regex(/^\d{1,12}(\.\d{1,4})?$/)
  .refine((v) => /[1-9]/.test(v), 'must be greater than zero')
/** A whole toman in IRR (multiple of 10), as every published price is. */
const wholeTomanIrr = irrString.refine((v) => BigInt(v) % 10n === 0n, 'must be a whole toman (multiple of 10 IRR)')
const bp = (min: number, max: number) => z.number().int().min(min).max(max)

export const seriesCreateBody = z.strictObject({
  name: text(40),
  method: z.enum(['manual', 'service']),
  /** Manual dollars: the first rate, IRR per 1 USD (the UI enters whole toman and sends × 10). */
  rateIrr: rateIrrString.optional(),
  staleAfterHours: z.number().int().min(1).max(24 * 30).default(24),
  pauseWhenStale: z.boolean().default(false),
  /** Second approval at or above this change (bp); capped at 30% so the control can't be switched off. */
  approvalThresholdBp: bp(0, 3000).default(1000),
})
export const seriesUpdateBody = seriesCreateBody.pick({ staleAfterHours: true, pauseWhenStale: true, approvalThresholdBp: true }).partial().strict()

export const ratePreviewBody = z.strictObject({ seriesId: z.uuid(), rateIrr: rateIrrString })
export const ratePublishBody = z.strictObject({
  seriesId: z.uuid(),
  rateIrr: rateIrrString,
  reason: text(200),
  source: optText(200),
  /** Future time: published by the scheduler then. */
  effectiveAt: isoDate.optional(),
  /** Republish an older value as a NEW version (rollback). */
  rollbackOf: z.uuid().optional(),
})
export const decisionBody = z.strictObject({ decision: z.enum(['approved', 'rejected']), note: optText(400) })

// ---- rules ----------------------------------------------------------------------------------------------

const common = {
  roundingIncrementIrr: z.number().int().min(10).max(10_000_000).refine((v) => v % 10 === 0, 'whole toman steps').default(10),
  rounding: z.enum(['half_up', 'up']).default('half_up'),
  minPriceIrr: wholeTomanIrr.nullable().default(null),
  maxPriceIrr: wholeTomanIrr.nullable().default(null),
  /** Lowest gross margin of the sale price (bp); below it the price is blocked unless separately authorised. */
  floorMarginBp: bp(0, 9_999).default(0),
}
/** markupBp = percent of COST; targetMarginBp = percent of SALE PRICE (PRD §6.3: not interchangeable). */
export const RULE_PARAMS = {
  FX_BASED: z.strictObject({ ...common, markupBp: bp(-10_000, 100_000).default(0), fixedFeeIrr: irrString.default('0') }),
  BULK_COST: z.strictObject({
    ...common,
    targetMarginBp: bp(0, 9_999),
    paymentFeeBp: bp(0, 9_999).default(0),
    allocatedCostIrr: irrString.default('0'),
    fixedFeeIrr: irrString.default('0'),
  }),
  FIXED_IRR: z.strictObject({ ...common, priceIrr: wholeTomanIrr, costIrr: irrString.nullable().default(null) }),
  CUSTOM_FORMULA: z.discriminatedUnion('template', [
    z.strictObject({ ...common, template: z.literal('fx_markup_min_profit'), markupBp: bp(-10_000, 100_000).default(0), minProfitIrr: irrString.default('0'), fixedFeeIrr: irrString.default('0') }),
    z.strictObject({ ...common, template: z.literal('irr_cost_markup'), costIrr: irrString, markupBp: bp(-10_000, 100_000).default(0), fixedFeeIrr: irrString.default('0') }),
  ]),
} as const
export type RuleParams = z.output<(typeof RULE_PARAMS)[keyof typeof RULE_PARAMS]>

export const ruleBody = z.strictObject({
  mode: z.enum(PRICING_MODES),
  fxSeriesId: z.uuid().nullable().default(null),
  params: z.record(z.string(), z.unknown()),
  reason: text(200),
  /** Package rules only: a temporary manual override that lapses back to the previous rule. */
  expiresAt: isoDate.nullable().default(null),
  /** Save a rule whose margin is below its floor as pending a second person's approval. */
  allowBelowFloor: z.boolean().default(false),
})
export const simulateBody = z.strictObject({
  packageId: z.uuid().optional(),
  /** Reference USD price in cents for a package not saved yet. */
  usdCents: z.string().regex(/^\d{1,9}$/).optional(),
  mode: z.enum(PRICING_MODES),
  fxSeriesId: z.uuid().nullable().default(null),
  params: z.record(z.string(), z.unknown()),
  /** What-if rate (IRR per USD) instead of the published one. */
  rateIrr: rateIrrString.optional(),
})

// ---- quotes ---------------------------------------------------------------------------------------------

export const quoteBody = z.strictObject({
  lines: z
    .array(z.strictObject({ packageId: z.uuid(), quantity: z.number().int().min(1).max(10) }))
    .min(1)
    .max(20)
    .refine((a) => new Set(a.map((l) => l.packageId)).size === a.length, 'duplicates'),
})

export type SeriesCreateBody = z.input<typeof seriesCreateBody>
export type RatePublishBody = z.input<typeof ratePublishBody>
export type RuleBody = z.input<typeof ruleBody>
export type SimulateBody = z.input<typeof simulateBody>
export type QuoteBody = z.input<typeof quoteBody>
