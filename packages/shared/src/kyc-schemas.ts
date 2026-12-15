// BIXY-04 request schemas (zod). Kept apart from kyc.ts so the web bundle stays free of zod.
import { z } from 'zod'
import { KYC_WINDOWS, REVIEW_REASONS, RISK_FLAG_KINDS, type KycCondition } from './kyc'
import { isValidNationalCode } from './national-code'
import { toLatinDigits } from './digits'

const BAD_CHAR = /(?!‌)[\p{Cc}\p{Cf}]/u
const text = (max: number) =>
  z.string().trim().min(1).max(max).refine((v) => !BAD_CHAR.test(v), 'bad characters').transform((v) => v.normalize('NFC'))
const multiline = (max: number) =>
  z.string().trim().max(max).refine((v) => !/(?!‌)(?![\n\t])[\p{Cc}\p{Cf}]/u.test(v), 'bad characters').transform((v) => v.normalize('NFC'))
const isoDate = z.iso.datetime({ offset: true })
/** Integer IRR, positive (thresholds). Toman inputs are converted by the client (× 10) and labelled. */
const irr = z.string().regex(/^\d{1,15}$/).refine((v) => BigInt(v) > 0n, 'must be greater than zero')
const amountOp = z.enum(['gte', 'gt'])
const window = z.enum(KYC_WINDOWS)
const level123 = z.union([z.literal(1), z.literal(2), z.literal(3)])

/** Normalised 10-digit national code (Persian/Latin digits, spaces and dashes accepted) with a valid checksum. */
export const nationalCodeSchema = z
  .string()
  .transform((v) => toLatinDigits(v).replace(/[\s\-‌]/g, ''))
  .refine(isValidNationalCode, 'INVALID_NATIONAL_CODE')

const leaf = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('cart_total'), op: amountOp, amountIrr: irr }),
  z.strictObject({ type: z.literal('line_unit_price'), op: amountOp, amountIrr: irr, extended: z.boolean().default(false) }),
  z.strictObject({ type: z.literal('sku_always_check') }),
  z.strictObject({ type: z.literal('sku_high_risk') }),
  z.strictObject({ type: z.literal('new_customer'), days: z.number().int().min(1).max(3650) }),
  z.strictObject({ type: z.literal('rolling_spend'), window, op: amountOp, amountIrr: irr }),
  z.strictObject({ type: z.literal('rolling_orders'), window, count: z.number().int().min(2).max(1000) }),
  z.strictObject({ type: z.literal('account_total'), op: amountOp, amountIrr: irr }),
  z.strictObject({ type: z.literal('risk_flag'), kinds: z.array(z.enum(RISK_FLAG_KINDS)).max(RISK_FLAG_KINDS.length).default([]) }),
  z.strictObject({ type: z.literal('always') }),
])
const group = (inner: z.ZodType<KycCondition>) =>
  z.strictObject({ type: z.literal('group'), operator: z.enum(['AND', 'OR']), conditions: z.array(inner).min(1).max(10) })
// Compound predicates nest two groups deep at most (enough for (A AND B) OR (C AND (D OR E))).
const depth2 = z.union([leaf, group(leaf as z.ZodType<KycCondition>)]) as z.ZodType<KycCondition>
export const conditionSchema = z.union([leaf, group(depth2)]) as z.ZodType<KycCondition>

const uuidList = z.array(z.uuid()).max(200).refine((a) => new Set(a).size === a.length, 'duplicates')

export const ruleSpecSchema = z
  .strictObject({
    key: z.string().trim().regex(/^[a-z0-9][a-z0-9_.-]{1,47}$/),
    name: text(80),
    enabled: z.boolean().default(true),
    priority: z.number().int().min(0).max(10_000).default(100),
    scope: z.strictObject({ gameIds: uuidList.default([]), packageIds: uuidList.default([]) }).default({ gameIds: [], packageIds: [] }),
    effectiveFrom: isoDate.nullable().default(null),
    effectiveTo: isoDate.nullable().default(null),
    operator: z.enum(['AND', 'OR']),
    conditions: z.array(conditionSchema).min(1).max(10),
    requiredLevel: level123,
    action: z.enum(['REQUIRE_LEVEL', 'REVIEW']).default('REQUIRE_LEVEL'),
    mandatory: z.boolean().default(false),
    message: text(300),
  })
  .refine((r) => !r.effectiveFrom || !r.effectiveTo || new Date(r.effectiveFrom) < new Date(r.effectiveTo), {
    message: 'effectiveTo must be after effectiveFrom',
    path: ['effectiveTo'],
  })
  // Rule keys under `limits.` are written by the limits settings only.
  .refine((r) => !r.key.startsWith('limits.'), { message: 'reserved key', path: ['key'] })

const capIrr = z.union([irr.refine((v) => BigInt(v) % 10n === 0n, 'must be a whole toman (multiple of 10 IRR)'), z.null()])
const caps = z.strictObject({ '1': capIrr, '2': capIrr, '3': capIrr })
/** A higher level never has a lower cap (null = no cap, i.e. unlimited). */
const ordered = (c: z.infer<typeof caps>) => {
  const v = [c['1'], c['2'], c['3']]
  for (let i = 1; i < 3; i++) {
    const lo = v[i - 1]
    const hi = v[i]
    if (lo === null && hi !== null) return false
    if (lo !== null && hi !== null && BigInt(hi) < BigInt(lo)) return false
  }
  return true
}
export const limitsSchema = z.strictObject({
  cartCap: z.strictObject({ on: z.boolean(), caps: caps.refine(ordered, 'a higher level never has a lower cap') }),
  accountCap: z.strictObject({ on: z.boolean(), caps: caps.refine(ordered, 'a higher level never has a lower cap') }),
  verifyAll: z.strictObject({ on: z.boolean(), level: z.union([z.literal(2), z.literal(3)]) }),
})

const levelConfig = z.strictObject({
  level: level123,
  name: text(40),
  guide: multiline(600),
  method: z.enum(['otp', 'auto', 'manual']),
  documents: z.array(z.strictObject({ label: text(80), note: z.string().trim().max(80), on: z.boolean() })).max(12).default([]),
})
export const levelsSchema = z
  .array(levelConfig)
  .length(3)
  .refine((ls) => ls.every((l, i) => l.level === i + 1), 'levels 1, 2, 3 in order')
  .refine((ls) => ls[0]!.method === 'otp' && ls[1]!.method !== 'otp' && ls[2]!.method === 'manual', 'L1 is SMS OTP, L2 auto or manual, L3 manual')

/** A new policy version: the complete snapshot (custom rules, limits, levels, outage), against the current version. */
export const policyBody = z
  .strictObject({
    baseVersion: z.number().int().min(0),
    note: text(200),
    levels: levelsSchema,
    limits: limitsSchema,
    outage: z.enum(['manual', 'wait']),
    rules: z.array(ruleSpecSchema).max(100),
  })
  .refine((p) => new Set(p.rules.map((r) => r.key)).size === p.rules.length, { message: 'duplicate rule key', path: ['rules'] })

const simLine = z.strictObject({
  packageId: z.uuid().optional(),
  gameId: z.uuid().optional(),
  unitPriceIrr: irr,
  quantity: z.number().int().min(1).max(100),
  alwaysCheck: z.boolean().default(false),
  highRisk: z.boolean().default(false),
  minLevel: z.number().int().min(0).max(3).default(0),
})
/** Simulator: a sample cart and customer against the current policy or inline rules (nothing is stored). */
export const kycSimulateBody = z.strictObject({
  rules: z.array(ruleSpecSchema).max(100).optional(),
  limits: limitsSchema.optional(),
  levels: levelsSchema.optional(),
  lines: z.array(simLine).min(1).max(20),
  customer: z
    .strictObject({
      level: z.number().int().min(1).max(3).default(1),
      accountAgeDays: z.number().min(0).max(36500).default(365),
      openFlags: z.array(z.enum(RISK_FLAG_KINDS)).default([]),
      previousAccountIrr: z.string().regex(/^\d{1,15}$/).default('0'),
      spendIrr: z.strictObject({ '24h': z.string().regex(/^\d{1,15}$/), '7d': z.string().regex(/^\d{1,15}$/), '30d': z.string().regex(/^\d{1,15}$/) }).partial().default({}),
      orders: z.strictObject({ '24h': z.number().int().min(0), '7d': z.number().int().min(0), '30d': z.number().int().min(0) }).partial().default({}),
    })
    .default({ level: 1, accountAgeDays: 365, openFlags: [], previousAccountIrr: '0', spendIrr: {}, orders: {} }),
  at: isoDate.optional(),
})

export const kycStartBody = z.discriminatedUnion('level', [
  z.strictObject({ level: z.literal(2), nationalCode: nationalCodeSchema, consent: z.literal(true), consentVersion: z.string().max(40), evaluationId: z.uuid().optional() }),
  z.strictObject({ level: z.literal(3), consent: z.literal(true), consentVersion: z.string().max(40), note: multiline(500).optional(), evaluationId: z.uuid().optional() }),
])
/** An L2 appeal re-sends the national code (the full code is deleted at every decision). */
export const appealBody = z.strictObject({ message: multiline(1000).refine((v) => v.length >= 5, 'too short'), nationalCode: nationalCodeSchema.optional() })
export const gateBody = z.strictObject({ quoteId: z.uuid() })

const reasonId = z.enum(REVIEW_REASONS.map((r) => r.value) as [string, ...string[]])
export const approveBody = z.strictObject({ message: multiline(500).optional() })
/** D11: request-changes and reject both need a reason. */
export const decideBody = z.strictObject({ reasonId, message: multiline(500).optional() })

export const levelChangeBody = z.strictObject({ level: level123, reason: text(300) })
export const riskFlagBody = z.strictObject({ userId: z.uuid(), kind: z.enum(RISK_FLAG_KINDS), note: text(300) })
export const resolveBody = z.strictObject({ note: text(300) })
export const exceptionBody = z.strictObject({
  userId: z.uuid(),
  /** null = a broad exemption: still never waives a mandatory rule or a product requirement. */
  ruleKey: z.string().trim().max(48).nullable(),
  reason: text(300),
  expiresAt: isoDate,
})
export const skuKycBody = z
  .strictObject({ alwaysCheck: z.boolean(), minLevel: z.number().int().min(0).max(3), highRisk: z.boolean() })
  .partial()
  .refine((b) => Object.keys(b).length > 0, 'nothing to change')
export const gameKycBody = z.strictObject({ highRisk: z.boolean() })

export const callbackBody = z.strictObject({
  eventId: z.string().min(8).max(100),
  providerRef: z.string().min(8).max(100),
  result: z.enum(['match', 'mismatch', 'manual_review', 'unavailable']),
})
