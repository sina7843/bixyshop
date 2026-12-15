// BIXY-03 pricing contracts (plain: the web imports these; zod lives in pricing-schemas.ts).
// Money crosses the API as strings: integer IRR (rial) for prices, decimal IRR per 1 USD for rates (≤ 4 places).
// The UI shows toman (1 toman = 10 IRR) and labels the unit on every amount.

/** PRD §6.1 per-SKU pricing modes. */
export const PRICING_MODES = ['FX_BASED', 'BULK_COST', 'FIXED_IRR', 'CUSTOM_FORMULA'] as const
export type PricingMode = (typeof PRICING_MODES)[number]
export const PRICING_MODE_FA: Record<PricingMode, string> = {
  FX_BASED: 'از دلار (قیمت دلاری × نرخ + سود)',
  BULK_COST: 'از هزینه‌ی واقعی خرید (حاشیه‌ی سود از فروش)',
  FIXED_IRR: 'ثابت (قیمت دستی)',
  CUSTOM_FORMULA: 'فرمول آماده',
}

/** Vetted, parameterised formula templates (no code is ever evaluated). */
export const FORMULA_TEMPLATES = ['fx_markup_min_profit', 'irr_cost_markup'] as const
export type FormulaTemplate = (typeof FORMULA_TEMPLATES)[number]
export const FORMULA_TEMPLATE_FA: Record<FormulaTemplate, string> = {
  fx_markup_min_profit: 'قیمت دلاری × نرخ × (۱ + درصد سود)، دست‌کم با سود ثابت حداقلی، + سود ثابت',
  irr_cost_markup: 'هزینه‌ی ریالی × (۱ + درصد سود) + سود ثابت؛ بدون نرخ دلار',
}

/** Why the engine gives no price (formula errors refuse a save; data errors leave the package without a price). */
export const PRICING_ERRORS = [
  'MISSING_USD_PRICE',
  'MISSING_RATE',
  'MISSING_COST',
  'DIVISOR_NON_POSITIVE',
  'NEGATIVE_PRICE',
  'ABOVE_MAX',
  'MARGIN_BELOW_FLOOR',
  'CURRENCY_MISMATCH',
] as const
export type PricingError = (typeof PRICING_ERRORS)[number]
/** Errors in the formula itself: a rule with one of these is never saved. */
export const FORMULA_ERRORS: readonly PricingError[] = ['DIVISOR_NON_POSITIVE', 'NEGATIVE_PRICE', 'ABOVE_MAX', 'CURRENCY_MISMATCH']
export const PRICING_ERROR_FA: Record<PricingError, string> = {
  MISSING_USD_PRICE: 'قیمت دلاری بسته ثبت نشده است.',
  MISSING_RATE: 'نرخ دلار این بسته منتشر نشده است.',
  MISSING_COST: 'هیچ خرید موجودی از تأمین‌کننده‌ی تأییدشده ثبت نشده است.',
  DIVISOR_NON_POSITIVE: 'جمع حاشیه‌ی سود و کارمزد باید کمتر از ۱۰۰٪ باشد.',
  NEGATIVE_PRICE: 'قیمت حساب‌شده صفر یا منفی است.',
  ABOVE_MAX: 'قیمت حساب‌شده از سقف قیمت بیشتر است.',
  MARGIN_BELOW_FLOOR: 'حاشیه‌ی سود از کف مجاز کمتر است.',
  CURRENCY_MISMATCH: 'واحد پول فرمول با روش قیمت جور نیست.',
}

/** Calculation steps the server returns for previews (the browser only formats them). */
export const PRICE_STEP_FA: Record<string, string> = {
  base: 'قیمت دلاری × نرخ (ریال)',
  markup: 'سود درصدی (ریال)',
  minProfit: 'حداقل سود (ریال)',
  unitCost: 'هزینه‌ی واقعی هر واحد (ریال)',
  allocated: 'هزینه‌ی سربار هر واحد (ریال)',
  landed: 'هزینه‌ی تمام‌شده (ریال)',
  grossUp: 'با حاشیه‌ی سود و کارمزد (ریال)',
  cost: 'هزینه‌ی ریالی (ریال)',
  fixedFee: 'سود ثابت (ریال)',
  raw: 'پیش از گرد کردن (ریال)',
  rounding: 'گرد کردن (ریال)',
  min: 'رساندن به کف قیمت (ریال)',
  price: 'قیمت فروش (ریال)',
}

export const RATE_STATUSES = ['pending_approval', 'scheduled', 'published', 'rejected'] as const
export type RateStatus = (typeof RATE_STATUSES)[number]
export const RATE_STATUS_FA: Record<RateStatus, string> = {
  pending_approval: 'در انتظار تأیید نفر دوم',
  scheduled: 'زمان‌بندی‌شده',
  published: 'منتشرشده',
  rejected: 'ردشده',
}
export const RULE_STATUSES = ['active', 'pending_approval', 'rejected'] as const
export type RuleStatus = (typeof RULE_STATUSES)[number]

// ---- responses ------------------------------------------------------------------------------------------

export interface PriceStep { key: string; irr: string }
export interface PriceEvaluation {
  /** Published price candidate (IRR integer string) or null. */
  priceIrr: string | null
  /** What the formula gives even when blocked (preview only). */
  candidateIrr: string | null
  error: PricingError | null
  usesFx: boolean
  /** Cost basis used for the margin, IRR decimal (2 places), or null when unknown. */
  costIrr: string | null
  /** Gross margin of the sale price, basis points (1% = 100), or null. */
  marginBp: number | null
  clamped: 'min' | null
  steps: PriceStep[]
}
export interface RateVersionDto {
  id: string
  seriesId: string
  version: number
  /** IRR per 1 USD, decimal string. */
  rateIrr: string
  status: RateStatus
  reason: string
  source: string | null
  effectiveAt: string | null
  publishedAt: string | null
  proposedBy: string
  proposedByName: string | null
  approvedBy: string | null
  rollbackOf: string | null
  publicationId: string | null
  createdAt: string
}
export interface FxSeriesDto {
  id: string
  name: string
  method: 'manual' | 'service'
  staleAfterHours: number
  pauseWhenStale: boolean
  approvalThresholdBp: number
  current: RateVersionDto | null
  stale: boolean
  paused: boolean
  /** Packages whose current price depends on this dollar. */
  linkedPackages: number
  pending: RateVersionDto[]
}
export interface PublicationDto {
  id: string
  kind: string
  status: 'running' | 'done'
  changed: number
  unchanged: number
  blocked: number
  createdAt: string
  finishedAt: string | null
}
export interface RatePreviewRow {
  packageId: string
  label: string
  gameName: string
  mode: PricingMode
  oldIrr: string | null
  newIrr: string | null
  changeBp: number | null
  marginBp: number | null
  error: PricingError | null
  large: boolean
}
export interface RatePreview {
  seriesId: string
  currentRateIrr: string | null
  proposedRateIrr: string
  changeBp: number | null
  requiresApproval: boolean
  rows: RatePreviewRow[]
  marginViolations: number
  largeChanges: number
}
export interface QuoteLineDto {
  packageId: string
  label: string
  gameName: string
  quantity: number
  unitPriceIrr: string
  lineTotalIrr: string
  skuPriceId: string
  publicationId: string
  ruleId: string | null
  fxRateVersionId: string | null
}
export interface QuoteDto {
  id: string
  currency: 'IRR'
  lines: QuoteLineDto[]
  subtotalIrr: string
  feesIrr: string
  taxIrr: string
  totalIrr: string
  createdAt: string
  expiresAt: string
  expired: boolean
  previousQuoteId: string | null
  requiresConfirmation: boolean
  confirmedAt: string | null
}
