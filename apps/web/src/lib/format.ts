// Number formatting of the design system (ported 1:1 from the approved bundle: Bixy.faDigits / Bixy.formatToman).
const FA_DIGITS = '۰۱۲۳۴۵۶۷۸۹'

/** Latin digits → Persian digits. Use for prices and counts, never for IDs, phones, codes or package amounts. */
export function faDigits(v: string | number): string {
  return String(v).replace(/\d/g, (d) => FA_DIGITS[Number(d)])
}

/** Toman amount in Persian digits with «٬» separators. Never rounds. Accepts integer strings (64-bit safe). */
export function formatToman(n: number | string | null | undefined): string {
  if (n == null || n === '') return ''
  const digits = typeof n === 'number' ? Math.trunc(n).toString() : String(n).replace(/[^\d]/g, '')
  return faDigits(digits.replace(/\B(?=(\d{3})+(?!\d))/g, '٬'))
}
