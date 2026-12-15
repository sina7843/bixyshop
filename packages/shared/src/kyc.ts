// BIXY-04 KYC and risk policy contracts (PRD §5). Plain types and constants only: the web imports this file,
// the zod request schemas live in kyc-schemas.ts.
//
// Levels follow the PRD (§5.2): L0 guest (browse only), L1 contact verified (every signed-in customer: SMS OTP),
// L2 identity matched (national code + consent + mobile ownership through a provider), L3 enhanced staff review.
// The design handoff numbers them one lower («احرازنشده» = L1, «سطح ۱» = L2, «سطح ۲» = L3); the names shown are
// admin settings of the policy.

export const KYC_LEVELS = [0, 1, 2, 3] as const
export type KycLevel = (typeof KYC_LEVELS)[number]
/** A signed-in customer verified their phone by SMS OTP. */
export const BASELINE_LEVEL = 1

export const KYC_WINDOWS = ['24h', '7d', '30d'] as const
export type KycWindow = (typeof KYC_WINDOWS)[number]
export const WINDOW_HOURS: Record<KycWindow, number> = { '24h': 24, '7d': 24 * 7, '30d': 24 * 30 }

export const RISK_FLAG_KINDS = ['chargeback', 'velocity', 'payer_mismatch', 'manual', 'identity_mismatch', 'duplicate_identity'] as const
export type RiskFlagKind = (typeof RISK_FLAG_KINDS)[number]
export const RISK_FLAG_FA: Record<RiskFlagKind, string> = {
  chargeback: 'سابقه برگشت پرداخت',
  velocity: 'تکرار غیرعادی خرید',
  payer_mismatch: 'ناهمخوانی پرداخت‌کننده',
  manual: 'علامت‌گذاری دستی همکار',
  identity_mismatch: 'ناهمخوانی کد ملی و موبایل',
  duplicate_identity: 'کد ملی تکراری',
}

export type AmountOp = 'gte' | 'gt'

/** Rule predicates. No code evaluation: only these shapes exist, checked by zod on the server. */
export type KycCondition =
  | { type: 'cart_total'; op: AmountOp; amountIrr: string }
  /** Any one line's unit price; with `extended`, also its quantity × unit price. */
  | { type: 'line_unit_price'; op: AmountOp; amountIrr: string; extended: boolean }
  | { type: 'sku_always_check' }
  | { type: 'sku_high_risk' }
  /** Account younger than `days`. */
  | { type: 'new_customer'; days: number }
  /** Earlier orders in the window plus this cart. */
  | { type: 'rolling_spend'; window: KycWindow; op: AmountOp; amountIrr: string }
  /** Earlier orders in the window plus this one reach `count`. */
  | { type: 'rolling_orders'; window: KycWindow; count: number }
  /** Every earlier order since sign-up plus this cart (D5: cumulative, never resets). */
  | { type: 'account_total'; op: AmountOp; amountIrr: string }
  /** An open risk flag of one of these kinds (empty = any kind). */
  | { type: 'risk_flag'; kinds: RiskFlagKind[] }
  | { type: 'always' }
  | { type: 'group'; operator: 'AND' | 'OR'; conditions: KycCondition[] }
export type KycConditionType = KycCondition['type']

export const CONDITION_FA: Record<KycConditionType, string> = {
  cart_total: 'جمع سبد',
  line_unit_price: 'قیمت یک قلم',
  sku_always_check: 'بسته با احراز همیشگی',
  sku_high_risk: 'بسته یا بازی پرریسک',
  new_customer: 'مشتری تازه',
  rolling_spend: 'مجموع خرید در بازه',
  rolling_orders: 'تعداد سفارش در بازه',
  account_total: 'مجموع خرید از ابتدای عضویت',
  risk_flag: 'علامت ریسک باز',
  always: 'همه‌ی خریدها',
  group: 'گروه شرط',
}
export const WINDOW_FA: Record<KycWindow, string> = { '24h': '۲۴ ساعت', '7d': '۷ روز', '30d': '۳۰ روز' }

export type KycAction = 'REQUIRE_LEVEL' | 'REVIEW'
export type RuleOrigin = 'custom' | 'limits'

export interface KycRuleSpec {
  /** Stable rule id across versions (exceptions name it). */
  key: string
  name: string
  enabled: boolean
  /** Lower first: orders the explanation and picks the message among equal levels. */
  priority: number
  /** Empty lists = every cart. Otherwise the rule applies to carts with a line in scope; line conditions look at those lines. */
  scope: { gameIds: string[]; packageIds: string[] }
  effectiveFrom: string | null
  effectiveTo: string | null
  operator: 'AND' | 'OR'
  conditions: KycCondition[]
  requiredLevel: 1 | 2 | 3
  /** REVIEW holds the cart for staff even at the required level. */
  action: KycAction
  /** Never waived by an exception. */
  mandatory: boolean
  /** Customer-facing reason (Persian). */
  message: string
}
export interface KycRuleDto extends KycRuleSpec {
  id: string
  origin: RuleOrigin
}

export type LevelMethod = 'otp' | 'auto' | 'manual'
export interface KycLevelConfig {
  level: 1 | 2 | 3
  name: string
  /** D27: what the customer reads on the verification step. */
  guide: string
  /** L1 = SMS OTP, L2 = auto (provider) or manual, L3 = manual only. */
  method: LevelMethod
  /** Descriptive list shown to the customer; no document images are collected (DECISIONS 2026-12-15). */
  documents: { label: string; note: string; on: boolean }[]
}

/** IRR caps per customer level (key = the customer's level), null = no cap. Admin settings, never legal limits. */
export type CapsByLevel = Record<'1' | '2' | '3', string | null>
export interface KycLimits {
  cartCap: { on: boolean; caps: CapsByLevel }
  accountCap: { on: boolean; caps: CapsByLevel }
  /** V-02 «احراز برای همه‌ی خریدها». */
  verifyAll: { on: boolean; level: 2 | 3 }
}
export type OutageMode = 'manual' | 'wait'

export interface KycPolicyDto {
  id: string | null
  version: number
  note: string | null
  levels: KycLevelConfig[]
  limits: KycLimits
  outage: OutageMode
  rules: KycRuleDto[]
  createdAt: string | null
  createdBy: string | null
}

export const DEFAULT_LEVELS: KycLevelConfig[] = [
  { level: 1, name: 'احرازنشده', guide: 'ورود با کد یک‌بارمصرف پیامکی.', method: 'otp', documents: [] },
  {
    level: 2,
    name: 'سطح ۱',
    guide: 'کد ملی را وارد کنید. مالکیت شماره موبایل با کد ملی بررسی می‌شود.',
    method: 'auto',
    documents: [
      { label: 'کد ملی', note: '۱۰ رقم', on: true },
      { label: 'شماره موبایل به نام خود مشتری', note: 'بررسی خودکار (شاهکار)', on: true },
    ],
  },
  { level: 3, name: 'سطح ۲', guide: 'همکار احراز درخواست شما را بررسی می‌کند.', method: 'manual', documents: [] },
]
const noCaps: CapsByLevel = { '1': null, '2': null, '3': null }
/** No thresholds by default: amounts are business decisions (IMPLEMENTATION_DECISIONS.md), entered by the owner. */
export const DEFAULT_LIMITS: KycLimits = { cartCap: { on: false, caps: noCaps }, accountCap: { on: false, caps: noCaps }, verifyAll: { on: false, level: 2 } }

// ---- evaluation ----------------------------------------------------------------------------------------

export type KycOutcome = 'READY_FOR_PAYMENT' | 'KYC_REQUIRED' | 'REVIEW_REQUIRED'

export interface ConditionResult {
  type: KycConditionType
  matched: boolean
  /** The measured value (IRR string, days, count, flag kinds) and the rule's threshold. */
  actual?: string
  threshold?: string
  window?: KycWindow
  children?: ConditionResult[]
}

export interface MatchedRequirement {
  source: 'rule' | 'sku'
  ruleId: string | null
  key: string
  name: string
  ruleSetVersion: number | null
  requiredLevel: number
  action: KycAction
  mandatory: boolean
  message: string
  /** Exception that waived it (never for mandatory rules or SKU requirements). */
  waivedBy: string | null
  conditions: ConditionResult[]
}

export interface KycAmounts {
  cartTotalIrr: string
  maxUnitPriceIrr: string
  maxLineTotalIrr: string
  /** Earlier orders since sign-up plus this cart. */
  accountTotalIrr: string
  previousAccountIrr: string
  spendIrr: Record<KycWindow, string>
  orders: Record<KycWindow, number>
}

export interface KycDecision {
  outcome: KycOutcome
  currentLevel: number
  requiredLevel: number
  paymentAllowed: boolean
  /** The requirement whose message the customer sees (highest level, then priority). */
  deciding: string | null
  messageFa: string | null
  matched: MatchedRequirement[]
  /** Enabled rules that did not match, with their condition results (simulator explanation). */
  notMatched: { key: string; name: string; conditions: ConditionResult[] }[]
  amounts: KycAmounts
  ruleSetVersion: number
}

export interface KycEvaluationDto extends KycDecision {
  id: string
  quoteId: string | null
  createdAt: string
}

// ---- verification requests ------------------------------------------------------------------------------

export const REQUEST_STATUSES = ['provider_pending', 'manual_review', 'changes_requested', 'approved', 'rejected', 'provider_unavailable'] as const
export type KycRequestStatus = (typeof REQUEST_STATUSES)[number]
export const OPEN_STATUSES: readonly KycRequestStatus[] = ['provider_pending', 'manual_review']
/** D11 «نتیجه بررسی»: provider (سیستمی), staff (دستی، {نام همکار}) or provider failure (خطای سرویس احراز). */
export type ResultSource = 'provider' | 'manual' | 'provider_error'
export type ProviderResult = 'match' | 'mismatch' | 'manual_review' | 'unavailable' | 'timeout' | 'pending'

export const REQUEST_STATUS_FA: Record<KycRequestStatus, string> = {
  provider_pending: 'در انتظار پاسخ سرویس احراز',
  manual_review: 'در انتظار بررسی همکار',
  changes_requested: 'نیازمند اصلاح',
  approved: 'تأییدشده',
  rejected: 'ردشده',
  provider_unavailable: 'سرویس احراز در دسترس نبود',
}

export const REVIEW_REASONS = [
  { value: 'mismatch', label: 'کد ملی با شماره موبایل یکی نیست' },
  { value: 'duplicate', label: 'این کد ملی برای حساب دیگری ثبت شده است' },
  { value: 'incomplete', label: 'اطلاعات کامل نیست' },
  { value: 'not_eligible', label: 'شرایط این سطح را ندارد' },
  { value: 'other', label: 'دلیل دیگر' },
] as const
export type ReviewReasonId = (typeof REVIEW_REASONS)[number]['value']

export interface KycRequestDto {
  id: string
  level: number
  status: KycRequestStatus
  source: ResultSource
  providerResult: ProviderResult | null
  nationalCodeMasked: string | null
  reasonId: string | null
  reasonFa: string | null
  message: string | null
  appealOf: string | null
  appealable: boolean
  createdAt: string
  decidedAt: string | null
}

export interface KycStatusDto {
  level: number
  levels: KycLevelConfig[]
  request: KycRequestDto | null
  /** Levels the customer may request now. */
  canRequest: number[]
  caps: { cartIrr: string | null; accountIrr: string | null; accountUsedIrr: string }
  consent: { version: string; purposeFa: string; retentionFa: string; reviewRequired: true }
  /** Mock provider: never enter a real national code. */
  mock: boolean
}

/** Consent text: purpose and retention (PRD §5.4). Draft until local legal review (IMPLEMENTATION_DECISIONS.md). */
export const KYC_CONSENT = {
  version: 'kyc-consent-draft-1',
  purposeFa:
    'کد ملی شما فقط برای بررسی مالکیت شماره موبایل (سطح احراز) و برای خریدهایی به کار می‌رود که سیاست فروشگاه احراز را لازم می‌داند.',
  retentionFa:
    'کد ملی کامل رمزنگاری‌شده و فقط تا پایان بررسی نگه داشته می‌شود؛ بعد از آن فقط چهار رقم آخر، نتیجه و تاریخ بررسی می‌ماند. مدت نگهداری نتیجه در انتظار تأیید حقوقی است.',
  reviewRequired: true,
} as const

/** VerificationChip status of a level (design handoff numbering). */
export function levelChip(level: number, request?: { status: KycRequestStatus } | null): 'unverified' | 'l1' | 'l2' | 'pending' | 'fix' {
  if (request && OPEN_STATUSES.includes(request.status)) return 'pending'
  if (request?.status === 'changes_requested') return 'fix'
  return level >= 3 ? 'l2' : level === 2 ? 'l1' : 'unverified'
}

export const levelName = (levels: readonly KycLevelConfig[], level: number) =>
  levels.find((l) => l.level === level)?.name ?? (level === 0 ? 'مهمان' : `L${level}`)
