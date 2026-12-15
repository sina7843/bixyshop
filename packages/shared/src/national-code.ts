import { toLatinDigits } from './digits'

/** Validates an Iranian national code (کد ملی) checksum. Accepts Persian/Arabic digits. */
export function isValidNationalCode(input: string): boolean {
  const s = toLatinDigits(input.trim())
  if (!/^\d{10}$/.test(s) || /^(\d)\1{9}$/.test(s)) return false
  let sum = 0
  for (let i = 0; i < 9; i++) sum += Number(s[i]) * (10 - i)
  const r = sum % 11
  const check = Number(s[9])
  return r < 2 ? check === r : check === 11 - r
}

/** Never show a full national code outside the KYC flow: ******1234. */
export function maskNationalCode(input: string): string {
  const s = toLatinDigits(input.trim())
  return s.length >= 4 ? `******${s.slice(-4)}` : '***'
}
