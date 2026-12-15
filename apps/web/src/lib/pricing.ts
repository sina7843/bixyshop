// BIXY-03 admin pricing: response shapes and display helpers. The server does all money maths; the browser only
// moves the decimal point (IRR → toman) and formats. Every amount is labelled «تومان» or «ریال».
import { faDigits, formatToman } from './format'
import { parseDecimal, toLatinDigits, type FxSeriesDto, type PriceEvaluation, type PricingError, type PricingMode, type PublicationDto, type RateVersionDto } from '@bixyshop/shared'

export interface RatesResponse { series: FxSeriesDto[]; log: (RateVersionDto & { seriesName: string; publication: PublicationDto | null })[] }
export interface RuleDto {
  id: string
  scope: 'package' | 'game'
  gameId: string | null
  packageId: string | null
  version: number
  mode: PricingMode
  fxSeriesId: string | null
  params: Record<string, unknown>
  reason: string
  expiresAt: string | null
  status: 'active' | 'pending_approval' | 'rejected'
  approvedBy: string | null
  createdBy: string | null
  createdAt: string
}
export interface PriceHistoryRow { id: string; kind: string; status: 'ok' | 'blocked'; priceIrr: string | null; previousIrr: string | null; error: PricingError | 'NO_RULE' | null; marginBp: number | null; createdAt: string }
export interface PackagePricing {
  packageId: string
  gameId: string
  usdCents: string | null
  priceIrr: string | null
  effectiveRuleId: string | null
  evaluation: PriceEvaluation | null
  rate: { versionId: string; rateIrr: string; version: number } | null
  rules: RuleDto[]
  history: PriceHistoryRow[]
}

/** IRR decimal string ("4491000.50") → toman text in Persian digits ("۴۴۹٬۱۰۰٫۰۵"), never rounded. */
export function irrToTomanText(irr: string | null | undefined): string {
  if (irr == null || !/^-?\d+(\.\d+)?$/.test(irr)) return '—'
  const neg = irr.startsWith('-')
  const [w = '0', f = ''] = irr.replace('-', '').split('.')
  const digits = `${w}${f}`.replace(/^0+(?=\d)/, '') || '0'
  const point = digits.length - f.length - 1 // toman = IRR / 10: one place to the left
  const whole = point > 0 ? digits.slice(0, point) : '0'
  const frac = (point > 0 ? digits.slice(point) : digits.padStart(-point + digits.length, '0')).replace(/0+$/, '')
  const text = `${formatToman(whole)}${frac ? `٫${faDigits(frac)}` : ''}`
  return neg && (whole !== '0' || frac) ? `−${text}` : text
}

/** Basis points → «۱۲٫۵٪». */
export const bpText = (bp: number | null | undefined) => (bp == null ? '—' : `${bp < 0 ? '−' : ''}${faDigits((Math.abs(bp) / 100).toString()).replace('.', '٫')}٪`)

/** Percent input (Persian digits, optional minus, ≤ 2 decimals) → basis points, or null. */
export function percentToBp(input: string): number | null {
  const s = toLatinDigits(input.trim()).replace(/^[−-]/, '-')
  const neg = s.startsWith('-')
  const v = parseDecimal(neg ? s.slice(1) : s || '0', 2)
  return v === null ? null : Number(v) * (neg ? -1 : 1)
}
/** Basis points → editable percent text. */
export const bpToPercent = (bp: unknown) => (typeof bp === 'number' ? (bp / 100).toString() : '')
/** IRR integer string → editable whole-toman text ('' when not a whole toman). */
export const irrToTomanInput = (irr: unknown) => (typeof irr === 'string' && /^\d+$/.test(irr) && BigInt(irr) % 10n === 0n ? (BigInt(irr) / 10n).toString() : '')

export const PUBLICATION_KIND_FA: Record<string, string> = {
  rate: 'تغییر نرخ',
  rule: 'تغییر قاعده',
  package: 'فرم بسته',
  cost: 'خرید تازه یا تغییر تأمین‌کننده',
  override_expired: 'پایان قیمت دستی',
  migration: 'انتقال از مرحله‌ی قبل',
}

export const faDateTime = (iso: string | null | undefined) =>
  iso ? new Date(iso).toLocaleString('fa-IR-u-ca-persian', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Tehran' }) : '—'
