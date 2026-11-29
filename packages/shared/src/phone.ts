import { toLatinDigits } from './digits'

/**
 * Normalises an Iranian mobile number to E.164 (+989XXXXXXXXX).
 * Accepts 09…, +98…, 0098…, 98…, 9… with Persian/Arabic/Latin digits and spaces, dashes or parentheses.
 * Returns null when it is not a valid Iranian mobile number.
 */
export function normalizeIranMobile(input: string): string | null {
  let s = toLatinDigits(input.trim()).replace(/[\s\-().\u200C\u200E\u200F]/g, '')
  if (s.startsWith('+')) s = s.slice(1)
  else if (s.startsWith('00')) s = s.slice(2)
  if (s.startsWith('98') && s.length === 12) s = s.slice(2)
  else if (s.startsWith('0')) s = s.slice(1)
  return /^9\d{9}$/.test(s) ? `+98${s}` : null
}

export function isIranMobile(input: string): boolean {
  return normalizeIranMobile(input) !== null
}

/** +989121236789 → 09121236789 (display form). */
export function toLocalMobile(e164: string): string {
  return e164.startsWith('+98') ? `0${e164.slice(3)}` : e164
}

/** Masks a phone for logs, audit and support: 0912***6789. Non-phones become '***'. */
export function maskPhone(input: string): string {
  const e164 = normalizeIranMobile(input)
  if (!e164) return '***'
  const local = toLocalMobile(e164)
  return `${local.slice(0, 4)}***${local.slice(-4)}`
}
