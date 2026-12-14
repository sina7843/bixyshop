// Number formatting of the design system (ported from the approved bundle: Bixy.faDigits / Bixy.formatToman).
import { toLatinDigits } from '@bixyshop/shared'

const FA_DIGITS = '۰۱۲۳۴۵۶۷۸۹'

/** Latin digits → Persian digits. Use for prices and counts, never for IDs, phones, codes or package amounts. */
export function faDigits(v: string | number): string {
  return String(v).replace(/\d/g, (d) => FA_DIGITS[Number(d)])
}

/**
 * Whole toman amount in Persian digits with «٬» separators and a «−» (U+2212) sign; never rounds (F-04).
 * Accepts a bigint, a safe-integer number, or an integer string (Persian/Arabic digits allowed, any length).
 * Anything else (decimals, NaN, unsafe numbers, text) throws in dev and shows «—» in production: toman has no
 * decimals; format IRR if fractions are ever needed. null/undefined render nothing.
 */
export function formatToman(n: bigint | number | string | null | undefined): string {
  if (n == null) return ''
  let s: string | null = null
  if (typeof n === 'bigint') s = n.toString()
  else if (typeof n === 'number') s = Number.isSafeInteger(n) ? String(n) : null
  else if (typeof n === 'string') {
    const t = toLatinDigits(n.trim())
    s = /^-?\d+$/.test(t) ? t : null
  }
  if (s === null) {
    if (import.meta.env.DEV) throw new Error(`formatToman: not a whole toman amount: ${String(n)}`)
    return '—'
  }
  const negative = s.startsWith('-')
  const digits = s.replace(/^-/, '').replace(/^0+(?=\d)/, '')
  const grouped = faDigits(digits.replace(/\B(?=(\d{3})+(?!\d))/g, '٬'))
  return negative && digits !== '0' ? `\u2212${grouped}` : grouped
}

/** Same phone, also when one side is masked like «0912 ••• 6789»: compares the first 4 and the last 4 digits. */
export function samePhone(a: string, b: string): boolean {
  const da = a.replace(/\D/g, '')
  const db = b.replace(/\D/g, '')
  return da.length >= 8 && db.length >= 8 && da.slice(0, 4) === db.slice(0, 4) && da.slice(-4) === db.slice(-4)
}
